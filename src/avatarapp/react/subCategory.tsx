// Adapted from RoAvatar (GPL-3.0) src/react/subCategory.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
//UNUSED
export default function SubCategory({currentCategory, currentSubCategory, setSubCategory}: {currentCategory: string, currentSubCategory: string, setSubCategory: (a: string) => void}): React.JSX.Element {
    return <button>{currentCategory}-{currentSubCategory}-{setSubCategory.name}</button>
}