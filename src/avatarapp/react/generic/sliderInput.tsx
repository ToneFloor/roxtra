// Adapted from RoAvatar (GPL-3.0) src/react/generic/sliderInput.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { useCallback, useEffect, useRef, useState } from "react"
import { mapNum } from "roavatar-renderer"

//slider input that takes value from 0 to 1 and calls setValue with value from 0 to 1
export default function SliderInput({value, setValue}: {value: number | (() => number), setValue: (value: number, mouseUp: boolean) => void}): React.JSX.Element {
    const [isDragging, setIsDragging] = useState(false)

    const sliderInput = useRef<HTMLDivElement>(null)
    
    const [updateCount, setUpdateCount] = useState<number>(0)

    const updateSlider = useCallback((e: MouseEvent, isMouseUp: boolean, forceMouseDown: boolean = false) => {
        if (e.buttons !== 1 && isDragging && !isMouseUp && !forceMouseDown) {
            setIsDragging(false)
        }

        if ((isDragging || forceMouseDown) && sliderInput.current && (e.buttons === 1 || isMouseUp || forceMouseDown)) {
            const mouseX = e.clientX
            const rect = sliderInput.current.getBoundingClientRect()
            const sliderLeft = rect.left
            const sliderRight = rect.left + rect.width

            //console.log(mouseX, sliderLeft, sliderRight)

            const value = Math.max(Math.min(mapNum(mouseX, sliderLeft, sliderRight, 0, 1),1),0)

            //console.log(value)
            setValue(value, isMouseUp)
        }
    }, [isDragging, setValue])

    useEffect(() => {
        const mouseMoveListener = (e: MouseEvent) => {
            e.preventDefault()
            updateSlider(e, false)
        }

        const mouseUpListener = (e: MouseEvent) => {
            setIsDragging(false)
            updateSlider(e as unknown as MouseEvent, true)
        }

        document.addEventListener("mousemove", mouseMoveListener)
        document.addEventListener("mouseup", mouseUpListener)
        
        return () => {
            document.removeEventListener("mousemove", mouseMoveListener)
            document.removeEventListener("mouseup", mouseUpListener)
        }
    })

    //update 30 times per second if value is a function
    useEffect(() => {
        const updateInterval = setInterval(() => {
            setUpdateCount((updateCount + 1) % 10000)
        }, 33)

        return () => {
            clearInterval(updateInterval)
        }
    })

    const trueValue = (value instanceof Function) ? value() : value

    return <div className="slider-input" ref={sliderInput} onMouseDown={(e) => {
            //console.log("down")
            e.preventDefault()
            setIsDragging(true)
            updateSlider(e as unknown as MouseEvent, false, true)
        }}>
        <div className={`slider-input-thumb${isDragging ? " slider-input-thumb-dragging" : ""}`} style={{left: trueValue * 100 + "%"}}></div>
        <div className="slider-input-fill" style={{width: trueValue * 100 + "%"}}></div>
    </div>
}