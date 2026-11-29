export const topics = ['General inquiry', 'Product support', 'Partnerships', 'Other']
export const limits = { name: 100, email: 254, message: 5000 }

const singleLineControls = /[\u0000-\u001f\u007f]/
const messageControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

// Accept one plain mailbox, never a display name or a recipient list.
export function isEmail(value) {
  if (typeof value !== 'string' || value.length > limits.email) return false
  const parts = value.split('@')
  return parts.length === 2 && parts[0].length <= 64 &&
    /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(parts[0]) &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(parts[1])
}

export function validateContact(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const data = Object.fromEntries(['name', 'email', 'topic', 'message'].map((key) => [
    key, typeof source[key] === 'string' ? source[key].trim() : '',
  ]))
  const errors = {}

  if (!data.name || data.name.length > limits.name || singleLineControls.test(data.name)) {
    errors.name = `Enter your name (up to ${limits.name} characters).`
  }
  if (!isEmail(data.email)) errors.email = 'Enter a valid email address.'
  if (!topics.includes(data.topic)) errors.topic = 'Select a topic from the list.'
  if (!data.message || data.message.length > limits.message || messageControls.test(data.message)) {
    errors.message = `Enter a message (up to ${limits.message} characters).`
  }

  return { data, errors }
}
