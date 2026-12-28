/** localStorage y sessionStorage que nunca fallan: sin almacenamiento disponible se comportan como vacíos. */

const attempt = <T>(action: () => T, otherwise: T): T => {
  try {
    return action()
  } catch {
    return otherwise
  }
}

const wrap = (storage: () => Storage) => ({
  get: (key: string) => attempt(() => storage().getItem(key), null),
  set: (key: string, value: string) => attempt(() => storage().setItem(key, value), undefined),
  remove: (key: string) => attempt(() => storage().removeItem(key), undefined),
  clear: () => attempt(() => storage().clear(), undefined),
  keys: () => attempt(() => Object.keys(storage()), []),
  getJson: <T>(key: string, otherwise: T): T =>
    attempt(() => JSON.parse(storage().getItem(key) ?? 'null') ?? otherwise, otherwise),
  setJson: (key: string, value: unknown) =>
    attempt(() => storage().setItem(key, JSON.stringify(value)), undefined)
})

/** Dura hasta que se borra. */
export const local = wrap(() => localStorage)

/** Dura lo que la pestaña. */
export const tab = wrap(() => sessionStorage)
