// Adapted from RoAvatar (GPL-3.0) src/react/context/alert-context.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { createContext } from 'react'

export const AlertContext = createContext<((text: string, duration: number, isWarning: boolean, isSuccess?: boolean) => void )| undefined>(undefined)