// PREVIEW ONLY
export const AndroidImportance = { HIGH: 4 }
export const setNotificationChannelAsync = async () => {}
export const getPermissionsAsync = async () => ({ granted: false })
export const requestPermissionsAsync = async () => ({ granted: false })
export const getDevicePushTokenAsync = async () => { throw new Error('preview') }
export const setNotificationHandler = () => {}
export const addPushTokenListener = () => ({ remove() {} })
export const addNotificationResponseReceivedListener = () => ({ remove() {} })
