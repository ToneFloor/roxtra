// Adapted from RoAvatar (GPL-3.0) src/react/generic/settings.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { Event } from "roavatar-renderer"

declare const browser: typeof chrome;

/** ROXTRA: the editor's own settings live under "rxav." so they never meet ROXTRA's keys. */
const KEY = (storage: string) => "rxav." + storage

const settingCache = new Map<string,unknown>()
export const OnSettingChange = new Event()

export async function getSetting(storage: string, defaultValue: unknown): Promise<unknown> {
    const cached = settingCache.get(storage)
    if (cached !== undefined) {
        return cached
    } else {
        const promise = new Promise<unknown>(resolve => {
            (chrome || browser).storage.local.get([KEY(storage)]).then((result) => {
                let value = defaultValue

                const storageResult = result[KEY(storage)]
                if (storageResult !== undefined && storageResult !== null) {
                    value = storageResult as boolean
                }

                settingCache.set(storage, value)
                OnSettingChange.Fire(storage, value)
                resolve(value)
            })
        })

        settingCache.set(storage, promise)

        return promise
    }
}

export async function setSetting(storage: string, value: unknown) {
    settingCache.set(storage, value)
    OnSettingChange.Fire(storage, value);
    (chrome || browser).storage.local.set({[KEY(storage)]: value})
}