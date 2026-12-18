import { Capacitor } from '@capacitor/core'

export async function saveExport(blob, filename) {
  if (Capacitor.isNativePlatform()) {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'), import('@capacitor/share'),
    ])
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_')
    const file = await Filesystem.writeFile({ path: `${Date.now()}-${safeName}`, data: base64, directory: Directory.Cache })
    await Share.share({ title: safeName, url: file.uri })
    return
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
