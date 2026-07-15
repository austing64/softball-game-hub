/** Vite inlines the file's contents as a string at build time. */
declare module '*.sql?raw' {
  const content: string
  export default content
}
