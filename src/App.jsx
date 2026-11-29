import { useState } from 'react'

const topics = ['General inquiry', 'Product support', 'Partnerships', 'Other']

export default function App() {
  const [submitted, setSubmitted] = useState(false)

  function handleSubmit(event) {
    event.preventDefault()
    setSubmitted(true)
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
          {submitted ? (
            <div className="success-state" role="status" aria-live="polite">
              <div className="success-mark" aria-hidden="true">✓</div>
              <p className="eyebrow">Message received</p>
              <h2>Thanks for reaching out.</h2>
              <p>We’ve got your note and will be in touch within one business day.</p>
              <button className="text-button" type="button" onClick={() => setSubmitted(false)}>Send another message <span aria-hidden="true">↗</span></button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="form-heading">
                <p className="form-kicker">LET’S TALK</p>
                <h2>How can we help?</h2>
                <p>Fields marked <span aria-hidden="true">*</span> are required.</p>
              </div>

              <div className="field-row">
                <label className="field">
                  <span>Your name <span className="required">*</span></span>
                  <input autoComplete="name" name="name" placeholder="Jane Smith" required />
                </label>
                <label className="field">
                  <span>Work email <span className="required">*</span></span>
                  <input autoComplete="email" name="email" type="email" placeholder="jane@company.com" required />
                </label>
              </div>

              <label className="field">
                <span>What’s this about? <span className="required">*</span></span>
                <select name="topic" defaultValue="" required>
                  <option value="" disabled>Select a topic</option>
                  {topics.map((topic) => <option key={topic}>{topic}</option>)}
                </select>
              </label>

              <label className="field message-field">
                <span>Your message <span className="required">*</span></span>
                <textarea name="message" placeholder="A few details will help us get the right person on it..." rows="5" required />
              </label>

              <div className="form-footer">
                <p>By submitting, you agree to our <a href="mailto:hello@northstar.studio?subject=Privacy%20policy">privacy policy</a>.</p>
                <button className="submit-button" type="submit">Send message <span aria-hidden="true">↗</span></button>
              </div>
            </form>
          )}
        </div>
      </section>
      <footer className="page-footer"><span>© 2025 Northstar Studio</span><span>Thoughtful work. Good people.</span></footer>
    </main>
  )
}
