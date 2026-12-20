// Adapted from RoAvatar (GPL-3.0) src/react/context/auth-context.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { createContext } from 'react'
import { Authentication } from 'roavatar-renderer'

export const AuthContext = createContext<Authentication | undefined>(undefined)