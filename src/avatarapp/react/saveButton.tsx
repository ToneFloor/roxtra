// Adapted from RoAvatar (GPL-3.0) src/react/saveButton.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra (one PATCH v4/avatar on an explicit click, no autosave).
import { useContext, useEffect, useRef, useState } from "react"
import { OutfitContext, OutfitFuncContext } from "./context/outfit-context"
import { AuthContext } from "./context/auth-context"
import RadialButton from "./generic/radialButton"
import { AlertContext } from "./context/alert-context"
import { LocalOutfit } from "roavatar-renderer"
import { saveAvatarModel } from "../rxSave"
import { tellParent } from "../rxBridge"
import { Tooltip } from "react-tooltip"
import { setSetting } from "./generic/settings"

export default function SaveButton({forceOn, historyIndex, historyLength}: {forceOn: boolean, historyIndex: number, historyLength: number}): React.JSX.Element {
    const auth = useContext(AuthContext)
    const outfit = useContext(OutfitContext)
    const alert = useContext(AlertContext)
    const outfitFunc = useContext(OutfitFuncContext)

    const lastHistoryIndexRef = useRef<number | undefined>(undefined)

    const [lastSaveIndex, setLastSaveIndex] = useState(0)
    const [justSaved, setJustSaved] = useState(false)
    const [saving, setSaving] = useState(false)

    if (lastHistoryIndexRef.current === undefined) {
        lastHistoryIndexRef.current = historyIndex
    }

    const validationIssues = outfit.getValidationIssues()
    const hasIssue = validationIssues.length > 0

    useEffect(() => {
        if (historyLength <= lastSaveIndex && historyLength > 0) {
            setLastSaveIndex(-1)
        }
    }, [historyLength, lastSaveIndex])

    useEffect(() => {
        if (historyIndex !== lastHistoryIndexRef.current) {
            lastHistoryIndexRef.current = historyIndex
            setJustSaved(false)

            //update recovery outfit
            try {
                const localOutfit = new LocalOutfit(outfit)
                localOutfit.bg = outfitFunc.outfitModel.background?.id || 0
                if (historyIndex >= 1) setSetting("recovery-outfit", localOutfit.toJson())
            } catch {
                console.warn("Failed to save recovery outfit")
            }
        }
    }, [historyIndex, outfit, setJustSaved, outfitFunc.outfitModel.background?.id])

    const buttonEnabled = (lastSaveIndex !== historyIndex || (forceOn && !justSaved)) && !hasIssue

    //TODO: compare the current outfit with the last saved one
    return <>
    <RadialButton effectDisabled={!buttonEnabled || saving} className={`save-button roboto-600${!buttonEnabled || saving ? " save-button-inactive" : ""}`} data-rx="rxav-save" onClick={(e) => {
        // ROXTRA: the avatar changes only on a real click on Save, with ONE request (rxSave.ts); there is no autosave
        if (!e.isTrusted || !auth || !buttonEnabled || saving) return
        setSaving(true)
        saveAvatarModel(auth, outfitFunc.outfitModel, forceOn).then((result) => {
            setSaving(false)
            if (result.ok) {
                setLastSaveIndex(historyIndex)
                setSetting("recovery-outfit", null)
                setJustSaved(true)
                if (result.sent) tellParent("saved")
                if (alert) alert(result.sent ? "Saved to your avatar" : "Nothing changed", 2500, false, true)
            } else if (alert) {
                let why = ""
                try { why = JSON.parse(result.text)?.errors?.[0]?.message ?? "" } catch { /* not json */ }
                alert(`Roblox did not save your avatar${why ? `: ${why}` : ` (${result.status || "network error"})`}`, 5000, false)
            }
        })
    }}>
        <span className="save-button-text">
            {saving ? "Saving..." : "Save"}
        </span>
        {hasIssue ? <span
        style={{position: "absolute", right: "15px"}}
        className="material-symbols-outlined"
        data-tooltip-content={validationIssues[0].text}
        data-tooltip-id="save-button-error"
        >error</span> : null}
    </RadialButton>
    <Tooltip id="save-button-error"/>
    </>
}