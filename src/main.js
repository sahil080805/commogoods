const API = 'https://dummyjson.com/products?limit=0';
const STORAGE = { cart: 'commongoods:cart', wishlist: 'commongoods:wishlist', user: 'commongoods:user' };
const money = (amount) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const readStored = (key, fallback) => { try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; } catch { return fallback; } };

class CatalogApi {
  async getProducts(signal) {
    const response = await fetch(API, { signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
    const payload = await response.json();
    if (!Array.isArray(payload.products)) throw new Error('The catalog returned an unexpected response.');
    return payload.products;
  }
}

class Storefront {
  constructor() {
    this.api = new CatalogApi();
    this.products = [];
    this.category = 'all';
    this.search = '';
    this.sort = 'featured';
    this.visibleLimit = 12;
    this.cart = readStored(STORAGE.cart, {});
    this.wishlist = new Set(readStored(STORAGE.wishlist, []));
    this.user = readStored(STORAGE.user, null);
    this.currentModal = null;
    this.abortController = null;
    this.toastTimer = null;
    this.searchTimer = null;
    this.$ = (selector) => document.querySelector(selector);
    this.grid = this.$('[data-product-grid]');
    this.bindEvents();
    this.updateBagCount();
    this.renderCategories();
    this.loadProducts();
  }

  bindEvents() {
    document.addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action) { this.handleAction(action, event.target.closest('[data-action]')); return; }
      const productTarget = event.target.closest('[data-product-id]');
      if (productTarget && !event.target.closest('.wish-button,.quick-add')) this.openProduct(productTarget.dataset.productId);
      const navCategory = event.target.closest('[data-nav-category]');
      if (navCategory) { this.category = navCategory.dataset.navCategory; this.visibleLimit = 12; this.render(); }
    });
    this.$('[data-search]').addEventListener('input', (event) => {
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => { this.search = event.target.value.trim().toLowerCase(); this.visibleLimit = 12; this.render(); }, 160);
    });
    this.$('[data-sort]').addEventListener('change', (event) => { this.sort = event.target.value; this.render(); });
    this.$('[data-overlay]').addEventListener('click', () => this.closePanels());
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.closePanels(); });
    document.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.product-card')) {
        event.preventDefault();
        this.openProduct(event.target.dataset.productId);
      }
    });
    this.$('[data-newsletter-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      this.$('[data-newsletter-message]').textContent = 'You’re on the list. Look out for a little note from us.';
      event.currentTarget.reset();
      this.toast('A little note is on its way.');
    });
  }

  async loadProducts() {
    this.abortController?.abort();
    this.abortController = new AbortController();
    this.showSkeletons();
    try {
      this.products = await this.api.getProducts(this.abortController.signal);
      this.renderCategories();
      this.render();
    } catch (error) {
      if (error.name === 'AbortError') return;
      this.$('[data-results-count]').textContent = 'The shelves are taking a moment';
      this.grid.innerHTML = `<div class="error-state"><h3>We couldn’t bring the collection in.</h3><p>${escapeHtml(error.message)} Check your connection and try again.</p><button class="button button-outline" data-action="retry">Try again <span aria-hidden="true">↻</span></button></div>`;
    }
  }

  showSkeletons() {
    this.grid.innerHTML = Array.from({ length: 8 }, () => '<div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div></div>').join('');
    this.$('[data-results-count]').textContent = 'Gathering the good things…';
  }

  renderCategories() {
    const counts = new Map();
    this.products.forEach((product) => counts.set(product.category, (counts.get(product.category) || 0) + 1));
    const categories = [...counts.keys()].sort((a, b) => a.localeCompare(b));
    if (this.category !== 'all' && !counts.has(this.category)) this.category = 'all';
    const items = [['all', 'Everything'], ...categories.map((category) => [category, this.prettyCategory(category)])];
    this.$('[data-category-list]').innerHTML = items.map(([key, label]) => `<button class="category-chip ${this.category === key ? 'active' : ''}" data-category="${escapeHtml(key)}">${escapeHtml(label)}</button>`).join('');
    this.$('[data-category-list]').querySelectorAll('[data-category]').forEach((button) => button.addEventListener('click', () => { this.category = button.dataset.category; this.visibleLimit = 12; this.renderCategories(); this.render(); }));
  }

  prettyCategory(category) { return category.split('-').map((word) => word[0]?.toUpperCase() + word.slice(1)).join(' '); }

  getVisibleProducts() {
    let products = this.products.filter((product) => (this.category === 'all' || product.category === this.category) && (!this.search || `${product.title} ${product.description} ${product.brand} ${product.category}`.toLowerCase().includes(this.search)));
    if (this.sort === 'price-low') products = [...products].sort((a, b) => a.price - b.price);
    if (this.sort === 'price-high') products = [...products].sort((a, b) => b.price - a.price);
    if (this.sort === 'rating') products = [...products].sort((a, b) => b.rating - a.rating);
    return products;
  }

  render() {
    const products = this.getVisibleProducts();
    const shown = products.slice(0, this.visibleLimit);
    this.$('[data-results-count]').textContent = `${products.length} thoughtful ${products.length === 1 ? 'find' : 'finds'}${this.search ? ` for “${escapeHtml(this.search)}”` : ''}`;
    this.$('[data-load-more-wrap]').hidden = products.length <= shown.length;
    if (!shown.length) {
      this.grid.innerHTML = `<div class="empty-state"><div class="empty-icon">✳</div><h3>Nothing on this shelf just yet.</h3><p>Try another search or browse the whole collection.</p><button class="button button-outline" data-action="clear-filters">See everything <span aria-hidden="true">↗</span></button></div>`;
      return;
    }
    this.grid.innerHTML = shown.map((product) => this.productCard(product)).join('');
  }

  productCard(product) {
    const saved = this.wishlist.has(product.id);
    const label = product.discountPercentage >= 12 ? 'A little less' : product.rating >= 4.8 ? 'Loved' : this.prettyCategory(product.category);
    return `<article class="product-card" data-product-id="${product.id}" tabindex="0" aria-label="View ${escapeHtml(product.title)}"><div class="product-image"><span class="product-badge">${escapeHtml(label)}</span><button class="wish-button ${saved ? 'saved' : ''}" data-action="wish" data-id="${product.id}" aria-label="${saved ? 'Remove from' : 'Add to'} favourites">${saved ? '♥' : '♡'}</button><img src="${escapeHtml(product.thumbnail)}" alt="${escapeHtml(product.title)}" loading="lazy" decoding="async"/><button class="quick-add" data-action="add" data-id="${product.id}"><span>Add to bag</span><span>+</span></button></div><div class="product-info"><div class="product-name-row"><h3 class="product-title">${escapeHtml(product.title)}</h3><span class="product-price">${money(product.price)}</span></div><div class="product-meta"><span>${escapeHtml(product.brand || this.prettyCategory(product.category))}</span><span class="product-rating">★ ${Number(product.rating).toFixed(1)}</span></div></div></article>`;
  }

  handleAction(action, element) {
    const id = Number(element?.dataset.id);
    if (action === 'cart') this.openCart();
    if (action === 'account') this.openAccount();
    if (action === 'close') this.closePanels();
    if (action === 'add') this.addToCart(id);
    if (action === 'wish') this.toggleWish(id);
    if (action === 'load-more') { this.visibleLimit += 12; this.render(); }
    if (action === 'retry') this.loadProducts();
    if (action === 'clear-filters') { this.category = 'all'; this.search = ''; this.$('[data-search]').value = ''; this.visibleLimit = 12; this.renderCategories(); this.render(); }
    if (action === 'quantity') this.changeQuantity(id, Number(element.dataset.delta));
    if (action === 'remove') this.changeQuantity(id, -Infinity);
    if (action === 'checkout') this.openCheckout();
    if (action === 'product-add') { this.addToCart(id); this.closePanels(); }
  }

  addToCart(id) {
    if (!this.products.some((product) => product.id === id)) return;
    this.cart[id] = (this.cart[id] || 0) + 1;
    this.persistCart();
    this.toast('Tucked into your bag.');
    if (this.$('[data-cart-drawer]').classList.contains('open')) this.renderCart();
  }

  changeQuantity(id, delta) {
    const next = delta === -Infinity ? 0 : (this.cart[id] || 0) + delta;
    if (next <= 0) delete this.cart[id]; else this.cart[id] = next;
    this.persistCart();
    this.renderCart();
  }

  persistCart() { localStorage.setItem(STORAGE.cart, JSON.stringify(this.cart)); this.updateBagCount(); }
  updateBagCount() {
    const count = Object.values(this.cart).reduce((sum, quantity) => sum + quantity, 0);
    this.$('[data-bag-count]').textContent = count;
    this.$('[data-drawer-count]').textContent = `(${count})`;
  }

  toggleWish(id) {
    if (this.wishlist.has(id)) { this.wishlist.delete(id); this.toast('Removed from your favourites.'); }
    else { this.wishlist.add(id); this.toast('Saved for a little later.'); }
    localStorage.setItem(STORAGE.wishlist, JSON.stringify([...this.wishlist]));
    this.render();
  }

  openCart() { this.returnFocusTarget = this.captureReturnFocus(); this.closePanels(false); this.$('[data-overlay]').hidden = false; requestAnimationFrame(() => this.$('[data-overlay]').classList.add('visible')); this.$('[data-cart-drawer]').classList.add('open'); this.$('[data-cart-drawer]').setAttribute('aria-hidden', 'false'); this.renderCart(); requestAnimationFrame(() => this.$('[data-cart-drawer] .close-button').focus()); }

  captureReturnFocus() {
    const active = document.activeElement;
    if (active?.closest('[data-cart-drawer]')) return this.$('.bag-trigger');
    if (active?.closest('[data-modal]')) return this.returnFocusTarget || this.$('.account-trigger');
    return active;
  }

  renderCart() {
    const rows = Object.entries(this.cart).map(([id, quantity]) => ({ product: this.products.find((item) => item.id === Number(id)), quantity })).filter((row) => row.product);
    const count = rows.reduce((sum, row) => sum + row.quantity, 0);
    const subtotal = rows.reduce((sum, row) => sum + row.product.price * row.quantity, 0);
    this.$('[data-drawer-count]').textContent = `(${count})`;
    const remaining = Math.max(0, 75 - subtotal);
    const progress = Math.min(100, subtotal / 75 * 100);
    this.$('[data-shipping-progress]').innerHTML = `<b>${remaining ? `You’re ${money(remaining)} away` : 'Lovely. Shipping is on us.'}</b> ${remaining ? 'from complimentary shipping.' : ''}<div class="progress-track"><span style="width:${progress}%"></span></div>`;
    this.$('[data-cart-items]').innerHTML = rows.length ? rows.map(({ product, quantity }) => `<div class="cart-row"><img src="${escapeHtml(product.thumbnail)}" alt=""/><div class="cart-row-info"><h3>${escapeHtml(product.title)}</h3><p>${escapeHtml(product.brand || this.prettyCategory(product.category))}</p><div class="quantity-control"><button data-action="quantity" data-id="${product.id}" data-delta="-1" aria-label="Decrease quantity">−</button><span>${quantity}</span><button data-action="quantity" data-id="${product.id}" data-delta="1" aria-label="Increase quantity">+</button></div></div><div class="cart-row-end"><strong>${money(product.price * quantity)}</strong><button class="remove-item" data-action="remove" data-id="${product.id}">Remove</button></div></div>`).join('') : '<div class="cart-empty"><div class="empty-icon">c.</div><h3>Your bag is taking a breather.</h3><p>There are lovely things waiting on the shelves.</p><button class="button button-outline" data-action="close">Back to browsing <span>↗</span></button></div>';
    this.$('[data-cart-footer]').innerHTML = rows.length ? `<div class="subtotal-line"><span>Subtotal</span><strong>${money(subtotal)}</strong></div><p>Shipping and taxes are figured out at checkout.</p><button class="button button-dark" data-action="checkout">A little checkout <span>↗</span></button>` : '';
  }

  openAccount() {
    if (this.user) {
      this.showModal(`<div class="modal-content"><p class="eyebrow">A familiar face</p><h2 id="modal-title">Hello, ${escapeHtml(this.user.name || this.user.email.split('@')[0])}.</h2><p>You’re signed in with ${escapeHtml(this.user.email)}.</p><button class="button button-dark" data-action="sign-out">Sign out <span>↗</span></button></div>`);
      this.$('[data-modal-content]').querySelector('[data-action="sign-out"]').addEventListener('click', () => { this.user = null; localStorage.removeItem(STORAGE.user); this.closePanels(); this.toast('You’re signed out. See you soon.'); });
      return;
    }
    this.showModal(`<div class="modal-content"><p class="eyebrow">A familiar face, or a new one</p><h2 id="modal-title">Welcome to the good side.</h2><p>Sign in to keep your favourites close and checkout a little quicker.</p><form class="auth-form" data-auth-form><label class="form-field">Your name<input name="name" autocomplete="name" placeholder="First name" required/></label><label class="form-field">Email address<input name="email" type="email" autocomplete="email" placeholder="you@example.com" required/></label><label class="form-field">Password<input name="password" type="password" autocomplete="current-password" placeholder="At least 6 characters" minlength="6" required/></label><button class="button button-dark">Continue <span>↗</span></button><p class="auth-footnote">This demo keeps a local sign-in on this device. No account is created on a server.</p></form></div>`);
    this.$('[data-auth-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      this.user = { name: data.get('name').trim(), email: data.get('email').trim() };
      localStorage.setItem(STORAGE.user, JSON.stringify(this.user));
      this.closePanels();
      this.toast(`Lovely to have you here, ${this.user.name}.`);
    });
  }

  openCheckout() {
    const subtotal = Object.entries(this.cart).reduce((sum, [id, quantity]) => sum + (this.products.find((product) => product.id === Number(id))?.price || 0) * quantity, 0);
    const shipping = subtotal >= 75 ? 0 : 6.5;
    const total = subtotal + shipping;
    this.closePanels(false);
    this.showModal(`<div class="modal-content"><p class="eyebrow">The last little step</p><h2 id="modal-title">Let’s send it your way.</h2><p>A demo checkout: your order is simulated and no payment is collected.</p><div class="checkout-summary"><div class="checkout-summary-line"><span>Subtotal</span><span>${money(subtotal)}</span></div><div class="checkout-summary-line"><span>Shipping</span><span>${shipping ? money(shipping) : 'On us'}</span></div><div class="checkout-summary-line total"><strong>Total</strong><strong>${money(total)}</strong></div></div><form class="checkout-form" data-checkout-form><div class="form-grid"><label class="form-field">First name<input name="firstName" autocomplete="given-name" value="${escapeHtml(this.user?.name || '')}" required/></label><label class="form-field">Last name<input name="lastName" autocomplete="family-name" required/></label></div><label class="form-field">Email<input name="email" type="email" autocomplete="email" value="${escapeHtml(this.user?.email || '')}" required/></label><label class="form-field">Street address<input name="address" autocomplete="street-address" required/></label><div class="form-grid"><label class="form-field">City<input name="city" autocomplete="address-level2" required/></label><label class="form-field">Postal code<input name="postal" autocomplete="postal-code" required/></label></div><button class="button button-dark">Place demo order <span>↗</span></button></form></div>`);
    this.$('[data-checkout-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      const orderNumber = `CG-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      this.cart = {};
      this.persistCart();
      this.showModal(`<div class="modal-content"><div class="success-mark">✓</div><p class="eyebrow">All tucked in</p><h2 id="modal-title">Your order is on its way.</h2><p>Thanks for choosing the thoughtful things. Your demo order number is <strong>${orderNumber}</strong>.</p><button class="button button-dark" data-action="finish-order">Back to the good things <span>↗</span></button></div>`);
      this.$('[data-modal-content]').querySelector('[data-action="finish-order"]').addEventListener('click', () => this.closePanels());
    });
  }

  openProduct(id) {
    const product = this.products.find((item) => item.id === Number(id));
    if (!product) return;
    this.showModal(`<div class="detail-layout"><div class="detail-image"><img src="${escapeHtml(product.thumbnail)}" alt="${escapeHtml(product.title)}"/></div><div class="detail-copy"><p class="eyebrow">${escapeHtml(this.prettyCategory(product.category))}</p><h2 id="modal-title">${escapeHtml(product.title)}</h2><p class="detail-price">${money(product.price)}</p><p class="detail-rating">★ ${Number(product.rating).toFixed(1)} · ${escapeHtml(product.brand || 'A considered find')}</p><p class="detail-description">${escapeHtml(product.description)}</p><button class="button button-dark" data-action="product-add" data-id="${product.id}">Add to your bag <span>↗</span></button></div></div>`);
  }

  showModal(content) {
    this.returnFocusTarget = this.captureReturnFocus();
    this.closePanels(false);
    this.$('[data-overlay]').hidden = false;
    requestAnimationFrame(() => this.$('[data-overlay]').classList.add('visible'));
    const modal = this.$('[data-modal]');
    modal.hidden = false;
    this.$('[data-modal-content]').innerHTML = content;
    requestAnimationFrame(() => { modal.classList.add('open'); modal.querySelector('.close-button')?.focus(); });
    this.currentModal = modal;
  }

  closePanels(hideOverlay = true) {
    const drawer = this.$('[data-cart-drawer]');
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    const modal = this.$('[data-modal]');
    modal.classList.remove('open');
    if (!modal.hidden) setTimeout(() => { if (!modal.classList.contains('open')) modal.hidden = true; }, 230);
    this.currentModal = null;
    const overlay = this.$('[data-overlay]');
    if (hideOverlay) { overlay.classList.remove('visible'); setTimeout(() => { if (!overlay.classList.contains('visible')) { overlay.hidden = true; this.returnFocusTarget?.focus?.(); this.returnFocusTarget = null; } }, 250); }
  }

  toast(message) {
    const element = this.$('[data-toast]');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => element.classList.remove('show'), 2200);
  }
}

new Storefront();
