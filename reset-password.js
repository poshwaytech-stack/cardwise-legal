// Password reset for CardWise accounts.
//
// Supabase's recovery email lands here, either directly or through the forwarder on index.html
// when the email was sent to the site root. The link carries a short-lived session in the URL
// fragment, and this page uses it for exactly one thing: setting a new password.
//
// Nothing is kept in the browser. The tokens are read once and scrubbed from the address bar, so
// they don't sit in history or travel with a copied URL, and the client holds the session in
// memory only.
(function () {
  const SUPABASE_URL = 'https://zovorcjeywryeditvgtc.supabase.co';
  // The public anon key, the same one shipped inside the app. It grants nothing on its own; what
  // this page can do comes from the recovery session in the link.
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpvdm9yY2pleXdyeWVkaXR2Z3RjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3Mjk0MDYsImV4cCI6MjA5NTMwNTQwNn0.KzHt3CYesTbKXJ3fJGohK-G9WbliqudJuify5RpWZ5w';

  // Supabase's default minimum. The server has the final say; this only spares a round trip.
  const MIN_LENGTH = 6;

  // Success arrives in the fragment; errors can arrive in either the fragment or the query.
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const read = (key) => hash.get(key) || query.get(key);
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  const type = read('type');
  const errorCode = read('error_code') || read('error');

  history.replaceState(null, '', location.pathname);

  const $ = (id) => document.getElementById(id);
  const show = (state) => {
    document.querySelectorAll('[data-state]').forEach((el) => {
      el.hidden = el.dataset.state !== state;
    });
  };

  // The CDN script didn't load: blocked, offline, or its integrity check failed.
  if (!window.supabase) {
    show('expired');
    return;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  async function start() {
    if (errorCode) return show('expired');

    if (type === 'recovery' && accessToken && refreshToken) {
      const { data, error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error || !data.session) return show('expired');
      const email = data.session.user.email || '';
      $('account').textContent = email;
      $('username').value = email;
      show('form');
      $('new-password').focus();
      return;
    }

    // A sign-up confirmation or similar. The account is already confirmed by the time the browser
    // gets here; the session that came with the link is ended rather than left unused.
    if (accessToken && refreshToken) {
      const { error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (!error) await client.auth.signOut({ scope: 'local' });
      return show('confirmed');
    }

    show('nolink');
  }

  function formError(message) {
    const box = $('form-error');
    box.textContent = message;
    box.hidden = !message;
  }

  function friendlyError(error) {
    if (error.code === 'same_password') return 'That’s your current password. Choose a new one.';
    if (error.code === 'weak_password') return error.message;
    if (error.status === 401 || error.status === 403) return null; // the session has lapsed
    return 'Couldn’t save your password. Check your connection and try again.';
  }

  $('show-passwords').addEventListener('change', (e) => {
    const type = e.target.checked ? 'text' : 'password';
    $('new-password').type = type;
    $('confirm-password').type = type;
  });

  $('reset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = $('new-password').value;
    if (password.length < MIN_LENGTH) return formError(`Use at least ${MIN_LENGTH} characters.`);
    if (password !== $('confirm-password').value) return formError('The two passwords don’t match.');

    formError('');
    const button = $('submit');
    button.disabled = true;
    button.textContent = 'Saving…';

    const { error } = await client.auth.updateUser({ password });
    if (error) {
      const message = friendlyError(error);
      if (!message) return show('expired');
      button.disabled = false;
      button.textContent = 'Save new password';
      return formError(message);
    }

    // Every session ends, not just this one. If someone else knew the old password, a reset should
    // cut off their access too, not leave them signed in on their own phone.
    await client.auth.signOut({ scope: 'global' });
    show('done');
  });

  start();
})();
