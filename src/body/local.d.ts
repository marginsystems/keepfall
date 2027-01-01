declare module 'virtual:local-actor' {
  export const loadActor: (() => Promise<LocalActorMaker>) | null
}
