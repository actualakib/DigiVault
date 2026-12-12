function renderTopbar(activeInitial) {
  const header = document.createElement('div');
  header.className = 'topbar';
  header.innerHTML = `
    <a class="brand" href="dashboard.html">DigiVault</a>
    <nav class="primary-navigation" aria-label="Main navigation">
      <a href="dashboard.html">Dashboard</a>
      <a href="personal-vault.html">Personal Vault</a>
      <a href="financial-vault.html">Financial Vault</a>
      <a href="quick-records.html">Quick Records</a>
      <a href="password-manager.html">Password Manager</a>
      <a href="certificates.html">Certificates</a>
      <a href="file-converter.html">File Converter</a>
      <a href="about.html#faqHeading">FAQ</a>
      <details class="nav-dropdown">
        <summary><span class="account-initial">${activeInitial || 'U'}</span> Account</summary>
        <div class="nav-dropdown-menu">
          <a href="profile.html">Account settings</a>
        </div>
      </details>
    </nav>
  `;
  document.body.prepend(header);

  // Mark the current page so keyboard and screen-reader users can identify their location.
  const currentPage = window.location.pathname.split('/').pop() || 'dashboard.html';
  header.querySelectorAll('.primary-navigation a').forEach((link) => {
    const targetPage = new URL(link.href).pathname.split('/').pop();
    if (targetPage === currentPage) link.setAttribute('aria-current', 'page');
  });
}

function renderFooter() {
  const footer = document.createElement('footer');
  footer.className = 'footer-links';
  footer.innerHTML = `
    <a class="about-link" href="about.html">About Us</a>
    <a class="about-link" href="about.html#faqHeading">FAQ</a>
  `;
  document.body.appendChild(footer);
}

export { renderTopbar, renderFooter };
