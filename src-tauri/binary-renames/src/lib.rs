//! Binary similarity for Git 2.56. The caller checks modes, attributes,
//! basename matches, rename limits and separation from the other files.
//! See Git v2.56.1 diffcore-delta.c and diffcore-rename.c.

const BINS: usize = 107_927;
const SCALE: u64 = 60_000;

pub struct Signature {
    size: usize,
    counts: Vec<u16>,
    overflow: Vec<(usize, u32)>,
}

impl Signature {
    /// For binary blobs Git counts bytes in spans ending at LF or 64 bytes.
    /// The two 32-bit accumulators rotate together, but additions wrap in
    /// the low half. The last span counts even without a final newline.
    pub fn binary(blob: &[u8]) -> Self {
        let mut counts = vec![0u32; BINS];
        let mut state = 0u64;
        let mut length = 0;
        for &byte in blob {
            let rotated = state.rotate_left(7);
            let low = (rotated as u32).wrapping_add(u32::from(byte));
            state = (rotated & !0xffff_ffff) | u64::from(low);
            length += 1;
            if length == 64 || byte == b'\n' {
                let key = low.wrapping_add(((state >> 32) as u32).wrapping_mul(97));
                counts[key as usize % BINS] += length;
                state = 0;
                length = 0;
            }
        }
        if length != 0 {
            let key = (state as u32).wrapping_add(((state >> 32) as u32).wrapping_mul(97));
            counts[key as usize % BINS] += length;
        }
        // Keep the hot comparison table compact. Only bins overflowing on
        // both sides can contribute anything above u16::MAX to the minimum.
        let mut overflow = Vec::new();
        let counts = counts
            .into_iter()
            .enumerate()
            .map(|(i, n)| {
                if n > u32::from(u16::MAX) {
                    overflow.push((i, n - u32::from(u16::MAX)));
                    u16::MAX
                } else {
                    n as u16
                }
            })
            .collect();
        Self {
            size: blob.len(),
            counts,
            overflow,
        }
    }

    fn similarity(&self, other: &Self, cutoff: u64) -> u64 {
        let larger = self.size.max(other.size);
        if larger == 0
            || larger > 2 * self.size.min(other.size)
            || self.size.min(other.size) as u64 * SCALE < (cutoff + 1) * larger as u64
        {
            return 0;
        }
        let mut shared = overlap(&self.counts, &other.counts);
        if !other.overflow.is_empty() {
            for &(i, extra) in &self.overflow {
                if let Ok(j) = other.overflow.binary_search_by_key(&i, |e| e.0) {
                    shared += extra.min(other.overflow[j].1);
                }
            }
        }
        u64::from(shared) * SCALE / larger as u64
    }
}

#[inline(always)]
fn sum_min(a: &[u16], b: &[u16]) -> u32 {
    a.iter().zip(b).map(|(&x, &y)| u32::from(x.min(y))).sum()
}

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx2")]
fn avx2_min(a: &[u16], b: &[u16]) -> u32 {
    sum_min(a, b)
}

fn overlap(a: &[u16], b: &[u16]) -> u32 {
    #[cfg(target_arch = "x86_64")]
    if std::is_x86_feature_detected!("avx2") {
        // SAFETY: the runtime check covers the only added target feature.
        return unsafe { avx2_min(a, b) };
    }
    sum_min(a, b)
}

/// One source index and Git's displayed similarity percentage per destination.
/// Positions refer to the original source order after exact matches. Missing
/// positions are smaller sources that score zero against every large file.
pub fn matches(
    old: &[Signature],
    positions: &[usize],
    new: &[Signature],
) -> Vec<Option<(usize, u64)>> {
    let rank = |part: &[Signature], start: usize| {
        let mut candidates = Vec::with_capacity(4 * part.len());
        for (to, added) in part.iter().enumerate() {
            // Git keeps four slots, replacing the first lowest score only
            // on strict improvement. Stable tie order matters for duplicates.
            let mut best = [(0, 0, 0); 4];
            for (from, deleted) in old.iter().enumerate() {
                let pos = positions[from];
                let slot = if pos < 4 {
                    pos
                } else {
                    (0..4).min_by_key(|&i| best[i].0).unwrap()
                };
                let score = added.similarity(deleted, best[slot].0);
                if score > best[slot].0 {
                    best[slot] = (score, from, start + to);
                }
            }
            candidates.extend(best);
        }
        candidates
    };
    let mid = new.len() / 2;
    let mut candidates = std::thread::scope(|scope| {
        let second = scope.spawn(|| rank(&new[mid..], mid));
        let mut first = rank(&new[..mid], 0);
        first.extend(second.join().unwrap());
        first
    });
    candidates.sort_by_key(|x| std::cmp::Reverse(x.0));
    let mut used = vec![false; old.len()];
    let mut result = vec![None; new.len()];
    for (score, from, to) in candidates {
        if score < SCALE / 2 {
            break;
        }
        if !used[from] && result[to].is_none() {
            result[to] = Some((from, score * 100 / SCALE));
            used[from] = true;
        }
    }
    result
}
