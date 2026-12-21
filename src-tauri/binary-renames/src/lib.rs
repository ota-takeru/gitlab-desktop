//! Binary similarity for Git 2.56. The caller checks modes, attributes,
//! basename matches, rename limits and separation from the other files.
//! See Git v2.56.1 diffcore-delta.c and diffcore-rename.c.

const BINS: usize = 107_927;
const SCALE: u64 = 60_000;

pub struct Signature {
    size: usize,
    counts: Vec<u32>,
}

impl Signature {
    /// For binary blobs Git counts bytes in spans ending at LF or 64 bytes.
    /// The two 32-bit accumulators rotate together, but additions wrap in
    /// the low half. The last span counts even without a final newline.
    pub fn binary(blob: &[u8]) -> Self {
        let mut counts = vec![0; BINS];
        let mut state = 0u64;
        let mut length = 0;
        for (index, &byte) in blob.iter().enumerate() {
            let rotated = state.rotate_left(7);
            let low = (rotated as u32).wrapping_add(u32::from(byte));
            state = (rotated & !0xffff_ffff) | u64::from(low);
            length += 1;
            if length == 64 || byte == b'\n' || index + 1 == blob.len() {
                let key = low.wrapping_add(((state >> 32) as u32).wrapping_mul(97));
                counts[key as usize % BINS] += length;
                state = 0;
                length = 0;
            }
        }
        Self {
            size: blob.len(),
            counts,
        }
    }

    fn similarity(&self, other: &Self) -> u64 {
        let larger = self.size.max(other.size);
        if larger == 0 || larger > 2 * self.size.min(other.size) {
            return 0;
        }
        let shared: u32 = self
            .counts
            .iter()
            .zip(&other.counts)
            .map(|(&a, &b)| a.min(b))
            .sum();
        u64::from(shared) * SCALE / larger as u64
    }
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
                let score = added.similarity(deleted);
                let pos = positions[from];
                let slot = if pos < 4 {
                    pos
                } else {
                    (0..4).min_by_key(|&i| best[i].0).unwrap()
                };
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
