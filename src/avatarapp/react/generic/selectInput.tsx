// Adapted from RoAvatar (GPL-3.0) src/react/generic/selectInput.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { useEffect, useRef, useState } from "react"

//custom select input
export default function SelectInput({value, setValue, alternatives, isUp, className = "", ...props}: React.ComponentPropsWithRef<'button'> & {value: string, setValue: (a: string) => void, alternatives: string[], isUp?: boolean, className?: string}): React.JSX.Element {
    const [open, setOpen] = useState(false)
    
    const selectRef = useRef<HTMLButtonElement | null>(null)

    useEffect(() => {
        const mouseUpListener = (e: MouseEvent) => {
            if (!selectRef.current?.contains(e.target as HTMLElement)) {
                setOpen(false)
            }
        }

        document.addEventListener("mouseup", mouseUpListener)
        
        return () => {
            document.removeEventListener("mouseup", mouseUpListener)
        }
    })

    return <button ref={selectRef} className={`select roboto-600 ${className}`} {...props} onClick={() => {
        setOpen(!open)
    }}>
        <span>{value}</span>
        {open ? <span className="material-symbols-outlined">keyboard_arrow_up</span> : <span className="material-symbols-outlined">keyboard_arrow_down</span>}
        <ul className={open ? "" : "icons-collapsed"} style={isUp ? {bottom: "2.2em"} : undefined}>
            {alternatives.map((val) => {
                return <button className="roboto-600" onClick={() => {
                    setValue(val)
                }
                }>
                    {val}
                </button>
            })}
        </ul>
    </button>
}