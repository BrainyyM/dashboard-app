import { useRef, useState } from 'react'
import { limits, topics, validateContact } from '../shared/contact.js'

export default function App() {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const sending = useRef(false)
  const isSubmitting = status === 'submitting'

  async function handleSubmit(event) {
    event.preventDefault()
    if (sending.current) return

    const form = event.currentTarget
    const { data, errors } = validateContact(Object.fromEntries(new FormData(form)))
    setFieldErrors(errors)
    setError('')
    if (Object.keys(errors).length) {
      setStatus('error')
      setError('Please check the highlighted fields.')
      form.elements.namedItem(Object.keys(errors)[0])?.focus()
      return
    }

    sending.current = true
    setStatus('submitting')
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const result = await response.json()
      if (!response.ok || result.ok !== true) {
        setFieldErrors(result.errors || {})
        throw new Error(result.error || 'We couldn’t confirm your message was sent. Please try again later or email us directly.')
      }
      setStatus('success')
    } catch (failure) {
      setStatus('error')
      setError(failure instanceof TypeError || failure instanceof SyntaxError
        ? 'We couldn’t confirm your message was sent. Please check your connection and try again, or email us directly.'
        : failure.message || 'Your message could not be sent. Please try again later.')
    } finally {
      sending.current = false
    }
  }

  function clearFieldError(event) {
    const name = event.target.name
    setFieldErrors((current) => ({ ...current, [name]: undefined }))
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="wordmark" href="#top" aria-label="Northstar home">
          <span className="brand-mark" aria-hidden="true">N</span>
          <span>northstar<span className="wordmark-dot">.</span></span>
        </a>
        <a className="topbar-link" href="mailto:hello@northstar.studio">hello@northstar.studio</a>
      </header>

      <section className="contact-layout" id="top">
        <div className="intro-panel">
          <p className="eyebrow"><span className="status-dot" /> Contact our team</p>
          <h1>Good things<br />start with <span>a hello.</span></h1>
          <p className="intro-copy">Have a question, an idea, or a project in mind? Tell us a little about it and the right person on our team will get back to you.</p>

          <div className="response-note">
            <div className="response-icon" aria-hidden="true">↗</div>
            <div>
              <p className="response-title">A real person, every time</p>
              <p className="response-copy">We usually reply within one business day.</p>
            </div>
          </div>

          <div className="contact-details">
            <span className="detail-label">Based in</span>
            <span>Brooklyn, NY <span className="detail-separator">/</span> Working everywhere</span>
          </div>
        </div>

        <div className="form-panel">
          {status === 'success' ? (
            <div className="success-state" role="status" aria-live="polite">
              <div className="success-mark" aria-hidden="true">✓</div>
              <p className="eyebrow">Message sent</p>
              <h2>Thanks for reaching out.</h2>
              <p>Your message is on its way. We usually reply within one business day.</p>
              <button className="text-button" type="button" onClick={() => { setStatus('idle'); setError(''); setFieldErrors({}) }}>Send another message <span aria-hidden="true">↗</span></button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} onChange={clearFieldError} aria-busy={isSubmitting}>
              <div className="form-heading">
                <p className="form-kicker">LET’S TALK</p>
                <h2>How can we help?</h2>
                <p>Fields marked <span aria-hidden="true">*</span> are required.</p>
              </div>

              <div className="field-row">
                <label className="field">
                  <span>Your name <span className="required">*</span></span>
                  <input autoComplete="name" name="name" placeholder="Jane Smith" maxLength={limits.name} disabled={isSubmitting} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'name-error' : undefined} required />
                  {fieldErrors.name && <span className="field-error" id="name-error">{fieldErrors.name}</span>}
                </label>
                <label className="field">
                  <span>Work email <span className="required">*</span></span>
                  <input autoComplete="email" name="email" type="email" placeholder="jane@company.com" maxLength={limits.email} disabled={isSubmitting} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'email-error' : undefined} required />
                  {fieldErrors.email && <span className="field-error" id="email-error">{fieldErrors.email}</span>}
                </label>
              </div>

              <label className="field">
                <span>What’s this about? <span className="required">*</span></span>
                <select name="topic" defaultValue="" disabled={isSubmitting} aria-invalid={Boolean(fieldErrors.topic)} aria-describedby={fieldErrors.topic ? 'topic-error' : undefined} required>
                  <option value="" disabled>Select a topic</option>
                  {topics.map((topic) => <option key={topic}>{topic}</option>)}
                </select>
                {fieldErrors.topic && <span className="field-error" id="topic-error">{fieldErrors.topic}</span>}
              </label>

              <label className="field message-field">
                <span>Your message <span className="required">*</span></span>
                <textarea name="message" placeholder="A few details will help us get the right person on it..." rows="5" maxLength={limits.message} disabled={isSubmitting} aria-invalid={Boolean(fieldErrors.message)} aria-describedby={fieldErrors.message ? 'message-error' : undefined} required />
                {fieldErrors.message && <span className="field-error" id="message-error">{fieldErrors.message}</span>}
              </label>

              {error && <p className="form-error" role="alert">{error}</p>}

              <div className="form-footer">
                <p>By submitting, you agree to our <a href="mailto:hello@northstar.studio?subject=Privacy%20policy">privacy policy</a>.</p>
                <button className="submit-button" type="submit" disabled={isSubmitting}><span role="status" aria-live="polite">{isSubmitting ? 'Sending…' : 'Send message'}</span> <span aria-hidden="true">↗</span></button>
              </div>
            </form>
          )}
        </div>
      </section>
      <footer className="page-footer"><span>© 2025 Northstar Studio</span><span>Thoughtful work. Good people.</span></footer>
    </main>
  )
}
