// Adapted from RoAvatar (GPL-3.0) src/react/generic/animation.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
export function capitalizeFirstLetter(str: string) {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

export const R6_Animations = ["Idle", "Walk", "Jump", "Fall", "Climb"]
export const R15_Animations = ["Idle", "Walk", "Run", "Jump", "Fall", "Swim", "Climb"]