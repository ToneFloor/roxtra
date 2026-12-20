// Adapted from RoAvatar (GPL-3.0) src/react/undoRedo.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { useEffect } from "react"

export default function UndoRedo({undo,redo,canUndo,canRedo}: {undo: () => void, redo: () => void, canUndo: boolean, canRedo: boolean}): React.JSX.Element {
    useEffect(() => {
        const keyDownListener = (e: KeyboardEvent) => {
            if ((e.target as HTMLElement)?.tagName == "INPUT") {
                return
            }

            if (e.ctrlKey && !e.shiftKey) {
                if (e.key === "z") {
                    undo()
                } else if (e.key === "y") {
                    redo()
                }
            } else if (e.ctrlKey && e.shiftKey) {
                if (e.key === "Z") {
                    redo()
                }
            }
        }

        document.addEventListener("keydown", keyDownListener)
        
        return () => {
            document.removeEventListener("keydown", keyDownListener)
        }
    })
    
    return <div className="undo-redo">
        <button title="Undo" className={`history-button undo${canUndo ? "" : " history-button-inactive"}`} onClick={undo}>
            <span className="material-symbols-outlined">undo</span>
        </button>
        <button title="Redo" className={`history-button redo${canRedo ? "" : " history-button-inactive"}`} onClick={redo}>
            <span className="material-symbols-outlined">redo</span>
        </button>
    </div>
}