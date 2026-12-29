function normalizePageUrl(value) {
  try {
    const url = new URL(value)
    url.hash = ''
    return url.href
  } catch {
    return null
  }
}

export function createSenderValidator({ getWindow, rendererUrl }) {
  const expectedUrl = normalizePageUrl(rendererUrl)
  if (!expectedUrl) throw new Error('URL del renderer no válida.')
  return (event) => {
    const window = getWindow()
    if (
      !window ||
      window.isDestroyed() ||
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      normalizePageUrl(event.senderFrame?.url) !== expectedUrl
    )
      throw new Error('Operación no permitida.')
  }
}
