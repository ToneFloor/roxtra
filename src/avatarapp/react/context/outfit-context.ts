// Adapted from RoAvatar (GPL-3.0) src/react/context/outfit-context.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { createContext } from 'react'
import { Instance, Outfit, OutfitModel } from 'roavatar-renderer'

export const OutfitContext = createContext<Outfit>(new Outfit())

export class AnimLock {
    locked: boolean = false
    lockType: "time" | "keyframe" | "none" = "time"
    deltaTimeMult: number = 1
    value: number = 0
}

export const OutfitFuncContext = createContext<{
    setOutfit: (a: Outfit) => void,
    _setOutfit: (a: Outfit) => void,
    animName: string,
    setAnimName: (a: string, force?: boolean) => void,
    setCanSetAnimName: (a: boolean) => void,
    animLock: AnimLock,
    setAnimLock: (a: AnimLock) => void,
    outfitModel: OutfitModel,
    setOutfitModel: (a: OutfitModel) => void,
    _setOutfitModel: (a: OutfitModel) => void,
    currentRig: Instance | undefined,
}>({
    setOutfit: () => {},
    _setOutfit: () => {},
    animName: "",
    setAnimName: () => {},
    setCanSetAnimName: () => {},
    animLock: new AnimLock(),
    setAnimLock: () => {},
    outfitModel: new OutfitModel(),
    setOutfitModel: () => {},
    _setOutfitModel: () => {},
    currentRig: undefined,
})