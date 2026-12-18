import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'

export const MaximizeContext = createContext<{
  maximized: boolean
  setMaximized: Dispatch<SetStateAction<boolean>>
}>({ maximized: false, setMaximized: () => undefined })

export function useMaximize() {
  return useContext(MaximizeContext)
}
