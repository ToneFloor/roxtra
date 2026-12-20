// Adapted from RoAvatar (GPL-3.0) src/react/generic/toggleButton.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
export default function ToggleButton({value, setValue}: {value: boolean, setValue: (a: boolean) => void}): React.JSX.Element {
    return <button className={`toggle-button${value ? " active" : ""}`} onClick={() => {setValue(!value)}}>
        <div></div>
    </button>
}