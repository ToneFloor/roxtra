// Adapted from RoAvatar (GPL-3.0) src/react/generic/tip.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import RadialButton from "./radialButton"

export default function Tip({active, text, setActive, className}: {active: boolean, text: string, setActive: (a: boolean) => void, className?: string}): React.JSX.Element {
    if (active) {
        return <div className={`tip ${className}`}>
            <div className="tip-arrow"></div>
            <span className="roboto-600">{text}</span>
            <RadialButton className="roboto-600" onClick={()=>{setActive(false)}}>Okay</RadialButton>
        </div>
    } else {
        return <></>
    }
}