// Adapted from RoAvatar (GPL-3.0) src/react/barCategory.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { SortDivision, type CategoryDictionary } from "roavatar-renderer"
import BarButton from "./barButton"

export default function BarCategory({children, source, currentCategory, setCurrentCategory, className = "" }: React.PropsWithChildren & { source?: typeof CategoryDictionary | typeof CategoryDictionary.Inventory | typeof CategoryDictionary.Inventory.Recent, currentCategory?: string, setCurrentCategory?: (a: string) => void, className?: string } ): React.JSX.Element {
    const realChildren = []

    if (source && setCurrentCategory) {
        for (const key of Object.keys(source)) {
            const value = source[key]

            if (!(value instanceof SortDivision)) {
                if (!key.startsWith("_")) {
                    realChildren.push(
                        <BarButton category={key} currentCategory={currentCategory} setCategory={setCurrentCategory}/>
                    )
                }
            } else {
                realChildren.push(<div className="bar-divider"></div>)
            }
        }
    }

    if (realChildren.length <= 0 && !children) {
        return <></>
    }

    return <div className={`dark-scrollbar bar-category ${className}`}>
        {realChildren}
        {children}
    </div>
}