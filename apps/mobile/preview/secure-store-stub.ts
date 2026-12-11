const m = new Map<string, string>()
const signedIn = () => typeof localStorage !== 'undefined' && localStorage.getItem('assay-preview-signed-in') === '1'
export const getItemAsync = async (k: string) => (signedIn() && k === 'assay.session.v1' ? JSON.stringify({ access: 'preview', refresh: 'preview', address: '7xKXq2m9Pd4WvB8nR3cYfT6uLhA1sZ5eJgQoNiDk3vMp' }) : m.get(k) ?? null)
export const setItemAsync = async (k: string, v: string) => void m.set(k, v)
export const deleteItemAsync = async (k: string) => void m.delete(k)
