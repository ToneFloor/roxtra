// Adapted from RoAvatar (GPL-3.0) src/react/generic/icon.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
export default function Icon({children, style}: React.PropsWithChildren & {style?: React.CSSProperties}): React.JSX.Element {
    return <span style={style} className='material-symbols-outlined'>{children}</span>
}