import '@testing-library/jest-dom/vitest'

// jsdom lacks these; framer-motion and auto-scroll call them.
window.scrollTo = () => {}
Element.prototype.scrollIntoView = () => {}
