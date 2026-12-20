// Adapted from RoAvatar (GPL-3.0) src/react/animationPicker.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { useContext } from "react";
import { OutfitFuncContext } from "./context/outfit-context";
import SelectInput from "./generic/selectInput";
import { AvatarType } from "roavatar-renderer";
import { capitalizeFirstLetter, R15_Animations, R6_Animations } from "./generic/animation";

export default function AnimationPicker(): React.JSX.Element  {
    const outfitFunc = useContext(OutfitFuncContext)

    const isR6 = outfitFunc.outfitModel.outfit.playerAvatarType === AvatarType.R6
    let alternatives = isR6 ? 
        R6_Animations : 
        R15_Animations
    alternatives = [...alternatives].reverse() //i dont like the most important ones being at the top
    const fixedAnimName = capitalizeFirstLetter(outfitFunc.animName)

    return <SelectInput
    className={"animation-picker"}
    value={alternatives.includes(fixedAnimName) ? fixedAnimName : "..."}
    setValue={(v) => {outfitFunc.setAnimName(v.toLowerCase())}}
    isUp={true}
    alternatives={alternatives}/>
}