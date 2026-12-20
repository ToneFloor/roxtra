// Adapted from RoAvatar (GPL-3.0) src/react/outfitViewerCategory.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra (avatar history from RoAvatar's own server removed).
import { useContext, useState } from "react";
import UserSearch from "./generic/userSearch";
import { API, ItemInfo } from "roavatar-renderer";
import ItemCard from "./itemCard";
import { AuthContext } from "./context/auth-context";
import NothingLoaded from "./nothingLoaded";
import { defaultOnClick } from "./categoryShared";
import { OutfitFuncContext } from "./context/outfit-context";

let lastLoadId = 0

interface OutfitInfo {
    id: number,
    isAvatar: boolean,
    name: string,
}

export default function OutfitViewerCategory(): React.JSX.Element {
    const auth = useContext(AuthContext)
    const outfitFuncContext = useContext(OutfitFuncContext)

    const [userId, _setUserId] = useState<number | undefined>(undefined)
    const [outfits, setOutfits] = useState<OutfitInfo[]>([])
    const [isLoading, setIsLoading] = useState<boolean>(false)
    const [failedToLoad, setFailedToLoad] = useState<boolean>(false)
    const selectedType = "Outfits"

    function loadOutfits(userId: number) {
        lastLoadId += 1
        const currentLoadId = lastLoadId
        
        setIsLoading(true)
        setFailedToLoad(false)

        API.Avatar.GetUserOutfits(userId).then((result) => {
            if (currentLoadId !== lastLoadId) return

            if (result instanceof Response) {
                setFailedToLoad(true)
            } else {
                setFailedToLoad(false)
                const outfitInfos: OutfitInfo[] = []
                outfitInfos.push({
                    id: userId,
                    isAvatar: true,
                    name: "Current Avatar",
                })

                for (const outfit of result.data) {
                    outfitInfos.push({
                        id: outfit.id,
                        isAvatar: false,
                        name: outfit.name,
                    })
                }
                setOutfits(outfitInfos)
            }
            setIsLoading(false)
        })
    }

    function setUserId(userId: number) {
        _setUserId(userId)
        if (selectedType === "Outfits") loadOutfits(userId)
    }

    return <div className="container">
        <div style={{
                display: "flex",
                width: "90%",
                justifyContent: "center",
                position: "relative",
            }}>
            <UserSearch userId={userId} setUserId={setUserId}/>
        </div>
        <div className="item-container dark-scrollbar">
            {failedToLoad ? 
            <NothingLoaded loadedAll={true} itemCount={0} forceText="An error occured"/>
            : <>
                {isLoading ? 
                new Array(25).fill(0).map(() => {return <ItemCard/>})
                : <>
                {selectedType === "Outfits" ? outfits.map((userOutfit) => {
                    const itemInfo = new ItemInfo(userOutfit.isAvatar ? "Avatar" : "Outfit", "Outfit", userOutfit.id, userOutfit.name)
                    itemInfo.creatorId = userId

                    return <ItemCard
                    auth={auth}
                    itemInfo={itemInfo}
                    onClick={(itemInfo) => {defaultOnClick(itemInfo, outfitFuncContext.outfitModel, outfitFuncContext.setOutfitModel, outfitFuncContext.setAnimName, outfitFuncContext.animName)}}
                    />
                }) : null}
                </>
                }
            </>}
        </div>
    </div>
}