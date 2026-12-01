(function () {
    let posts = [];
    let searchInput;
    let searchResults;

    // Load posts data
    async function loadPosts() {
        try {
            const response = await fetch('/posts.json');
            posts = await response.json();
        } catch (error) {
            console.error('Failed to load posts:', error);
        }
    }

    // Simple search function
    function searchPosts(query) {
        if (!query || query.length < 2) {
            return [];
        }

        const lowerQuery = query.toLowerCase();

        return posts.filter(post => {
            const titleMatch = post.title.toLowerCase().includes(lowerQuery);
            const excerptMatch = post.excerpt?.toLowerCase().includes(lowerQuery);
            const contentMatch = post.content?.toLowerCase().includes(lowerQuery);

            return titleMatch || excerptMatch || contentMatch;
        }).slice(0, 5); // Limit to 5 results
    }

    // Highlight matching text
    function highlightText(text, query) {
        if (!query || !text) return text;

        const regex = new RegExp(`(${query})`, 'gi');
        return text.replace(regex, '<mark>$1</mark>');
    }

    // Format date for display
    function formatDate(dateStr) {
        if (!dateStr) return '';

        // Parse DD-MM-YYYY format
        const [day, month, year] = dateStr.split('-').map(Number);
        if (!day || !month || !year) return dateStr; // fallback if format is wrong

        const months = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
            'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

        const monthName = months[month - 1];
        return `${day} ב${monthName} ${year}`;
    }

    // Display search results
    function displayResults(results, query) {
        if (results.length === 0) {
            searchResults.innerHTML = '<div class="no-results">לא נמצאו תוצאות</div>';
            searchResults.classList.remove('hidden');
            return;
        }

        const html = results.map(post => `
      <a href="${post.url}" class="search-result-item">
        <div class="search-result-title">${highlightText(post.title, query)}</div>
        <div class="search-result-excerpt">${highlightText(post.excerpt || '', query)}</div>
        <div class="search-result-date">${formatDate(post.date)}</div>
      </a>
    `).join('');

        searchResults.innerHTML = html;
        searchResults.classList.remove('hidden');
    }

    // Handle search input
    function handleSearch(event) {
        const query = event.target.value.trim();

        if (query.length < 2) {
            searchResults.classList.add('hidden');
            return;
        }

        const results = searchPosts(query);
        displayResults(results, query);
    }

    // Close search results when clicking outside
    function handleClickOutside(event) {
        if (!searchInput.contains(event.target) && !searchResults.contains(event.target)) {
            searchResults.classList.add('hidden');
        }
    }

    // Toggle search on mobile
    function toggleSearch() {
        const searchContainer = document.getElementById('search-container');
        const isActive = searchContainer.classList.toggle('active');
        
        if (isActive) {
            // Wait for animation and ensure element is visible before focusing
            setTimeout(() => {
                if (searchInput && typeof searchInput.focus === 'function') {
                    searchInput.focus();
                }
            }, 350);
        } else {
            searchInput.value = '';
            searchResults.classList.add('hidden');
        }
    }

    // Initialize search
    async function init() {
        searchInput = document.getElementById('search-input');
        searchResults = document.getElementById('search-results');

        if (!searchInput || !searchResults) {
            return; // Search not on this page
        }

        await loadPosts();

        // Add event listeners
        searchInput.addEventListener('input', handleSearch);
        document.addEventListener('click', handleClickOutside);
        
        // Mobile search toggle
        const searchToggle = document.getElementById('search-toggle');
        if (searchToggle) {
            searchToggle.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleSearch();
            });
        }

        // Focus search on '/' key
        document.addEventListener('keydown', (e) => {
            if (e.key === '/' && document.activeElement !== searchInput) {
                e.preventDefault();
                searchInput.focus();
            }
        });
    }

    // Sticky navigation on scroll
    function handleStickyNav() {
        const nav = document.querySelector('nav');
        if (!nav) return;

        // Create placeholder to prevent layout shift
        const placeholder = document.createElement('div');
        placeholder.style.display = 'none';
        nav.parentNode.insertBefore(placeholder, nav);

        // Function to get current nav height including margins
        function getNavTotalHeight() {
            const navStyles = window.getComputedStyle(nav);
            const originalNavHeight = nav.offsetHeight;
            const marginBottom = parseFloat(navStyles.marginBottom);
            return originalNavHeight + marginBottom;
        }

        let isSticky = false;
        let ticking = false;
        const fadeDuration = 250; // keep in sync with nav.fading in navigation.css
        const hysteresis = 8; // small gap between show/hide points to prevent flickering
        let fadeTimer = null;

        // Where the original (in-page) header ends, measured from the top of the page.
        // While the nav is floating (or still fading out), the placeholder holds its place in the page.
        function getNavBottom() {
            const el = placeholder.style.display === 'block' ? placeholder : nav;
            return el.offsetTop + el.offsetHeight;
        }

        function updateNav() {
            const currentScrollY = window.scrollY;
            const navBottom = getNavBottom();

            // Show the floating nav once the original header has scrolled fully out of view,
            // and fade it out as soon as the original header starts coming back into view
            const showThreshold = navBottom + hysteresis;
            const hideThreshold = navBottom;

            if (!isSticky && currentScrollY > showThreshold) {
                isSticky = true;
                
                // Set placeholder to current total height (recalculated for responsive)
                placeholder.style.height = getNavTotalHeight() + 'px';
                placeholder.style.display = 'block';
                
                // Cancel a fade-out that is still running
                clearTimeout(fadeTimer);
                nav.classList.remove('fading');
                nav.classList.add('sticky');
            } else if (isSticky && currentScrollY < hideThreshold) {
                isSticky = false;
                
                // Fade the floating pill out while it is still fixed,
                // then drop the nav back into the page
                nav.classList.add('fading');
                clearTimeout(fadeTimer);
                fadeTimer = setTimeout(() => {
                    nav.classList.remove('sticky', 'fading');
                    placeholder.style.display = 'none';
                }, fadeDuration);
            }

            ticking = false;
        }

        function requestTick() {
            if (!ticking) {
                requestAnimationFrame(updateNav);
                ticking = true;
            }
        }

        window.addEventListener('scroll', requestTick, { passive: true });
    }

    // ========================================
    // HAMBURGER MENU
    // ========================================
    
    function initHamburgerMenu() {
        const hamburger = document.getElementById('hamburger');
        const mobileMenu = document.getElementById('mobile-menu');
        const mobileSearchToggle = document.getElementById('mobile-search-toggle');
        const searchContainer = document.getElementById('search-container');
        
        if (!hamburger || !mobileMenu) return;
        
        // Check if mobile
        const isMobile = () => window.innerWidth <= 768;
        
        // Helper to close menu
        function closeMenu() {
            if (!mobileMenu.classList.contains('active')) return;
            
            mobileMenu.classList.remove('active');
            hamburger.classList.remove('active');
            hamburger.setAttribute('aria-expanded', 'false');
        }
        
        // Helper to close search
        function closeSearch() {
            if (!searchContainer?.classList.contains('active')) return;
            
            searchContainer.classList.remove('active');
            const searchInput = document.getElementById('search-input');
            if (searchInput) {
                searchInput.value = '';
                document.getElementById('search-results')?.classList.add('hidden');
            }
        }
        
        // Toggle mobile menu
        hamburger.addEventListener('click', (e) => {
            e.stopPropagation();
            const willOpen = !mobileMenu.classList.contains('active');
            
            if (willOpen) {
                mobileMenu.classList.add('active');
                hamburger.classList.add('active');
                hamburger.setAttribute('aria-expanded', 'true');
            } else {
                closeMenu();
            }
        });
        
        // Close menu when clicking on a link
        mobileMenu.querySelectorAll('a').forEach(link => {
            link.addEventListener('click', () => {
                closeMenu();
            });
        });
        
        // Mobile search toggle - focus search and close menu
        if (mobileSearchToggle) {
            mobileSearchToggle.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                // Close menu first
                mobileMenu.classList.remove('active');
                hamburger.classList.remove('active');
                hamburger.setAttribute('aria-expanded', 'false');
                
                // Open search container and focus input
                if (searchContainer) {
                    searchContainer.classList.add('active');
                    
                    // Focus after animation
                    const searchInput = document.getElementById('search-input');
                    if (searchInput) {
                        setTimeout(() => {
                            searchInput.focus();
                        }, 350);
                    }
                }
            });
        }
        
        // Close menu on escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (searchContainer?.classList.contains('active')) {
                    closeSearch();
                } else if (mobileMenu.classList.contains('active')) {
                    closeMenu();
                }
            }
        });
        
        // Handle clicking outside to close menu or search
        document.addEventListener('click', (e) => {
            if (!isMobile()) return;
            
            // Close menu if clicking outside
            if (mobileMenu.classList.contains('active')) {
                if (!mobileMenu.contains(e.target) && !hamburger.contains(e.target)) {
                    closeMenu();
                }
            }
            
            // Close search if clicking outside
            const searchToggle = document.getElementById('search-toggle');
            if (searchContainer?.classList.contains('active')) {
                if (!searchContainer.contains(e.target) && 
                    !searchToggle?.contains(e.target) &&
                    !mobileSearchToggle?.contains(e.target)) {
                    closeSearch();
                }
            }
        });
    }

    // ========================================
    // MATOMO TRACKING
    // ========================================
    // Clicks are tracked from data-track-category / -action / -name attributes in the HTML,
    // so a new button only needs those attributes. Page views, outlinks and time on page
    // (heartbeat) are set up in the layout.

    function trackEvent(category, action, name, value) {
        if (typeof _paq === 'undefined') return;
        const event = ['trackEvent', category, action];
        if (name) event.push(name);
        if (name && typeof value === 'number') event.push(value);
        _paq.push(event);
    }

    function initClickTracking() {
        document.addEventListener('click', function (e) {
            // Post cards (homepage, blog page, related posts)
            const card = e.target.closest('.post-card');
            if (card) {
                const title = card.querySelector('.post-card-title, h3, h2')?.textContent.trim() || 'Unknown Post';
                const category = card.closest('.related-posts') ? 'Related Posts' : 'Post Card';
                trackEvent(category, 'Click', title);
                return;
            }

            // Search results
            const result = e.target.closest('.search-result-item');
            if (result) {
                const title = result.querySelector('.search-result-title')?.textContent.trim() || 'Unknown';
                trackEvent('Search', 'Result Click', title);
                return;
            }

            // Logo
            if (e.target.closest('.logo')) {
                trackEvent('Navigation', 'Click', 'Logo/Home');
                return;
            }

            // Anything marked up with data-track-* attributes
            const el = e.target.closest('[data-track-category]');
            if (el) {
                trackEvent(
                    el.dataset.trackCategory,
                    el.dataset.trackAction || 'Click',
                    el.dataset.trackName || el.textContent.trim().slice(0, 80)
                );
            }
        });
    }

    // Site search report (Matomo › Behaviour › Site Search)
    function initSearchTracking() {
        const searchInput = document.getElementById('search-input');
        if (!searchInput) return;
        let debounce = null;

        searchInput.addEventListener('input', function () {
            clearTimeout(debounce);
            const query = this.value.trim();
            if (query.length < 2) return;
            debounce = setTimeout(() => {
                if (typeof _paq === 'undefined') return;
                const count = document.querySelectorAll('#search-results .search-result-item').length;
                _paq.push(['trackSiteSearch', query, false, count]);
            }, 1200);
        });
    }

    // How far readers get through the post text itself (not the header image or footer)
    function initScrollTracking() {
        const text = document.querySelector('main > article .prose');
        if (!text) return;

        const milestones = [25, 50, 75, 100];
        const reached = new Set();
        const pageTitle = document.title.split('|')[0].trim();
        let ticking = false;

        function check() {
            ticking = false;
            const rect = text.getBoundingClientRect();
            const seen = window.innerHeight - rect.top;
            const percent = Math.min(100, Math.round((seen / rect.height) * 100));
            milestones.forEach(m => {
                if (percent >= m && !reached.has(m)) {
                    reached.add(m);
                    trackEvent('Scroll Depth', m + '%', pageTitle, m);
                }
            });
        }

        window.addEventListener('scroll', function () {
            if (!ticking) {
                ticking = true;
                requestAnimationFrame(check);
            }
        }, { passive: true });
    }

    function initMatomoTracking() {
        initClickTracking();
        initSearchTracking();
        initScrollTracking();
    }

    // ========================================
    // SHARE BUTTONS (end of post)
    // ========================================

    function initShareButtons() {
        const box = document.querySelector('.share-box');
        if (!box) return;

        const canonical = document.querySelector('link[rel="canonical"]')?.href || location.href.split('?')[0];
        const title = document.title.split('|')[0].trim();

        // Tag shared links so visits from shares show up as their own campaign in Matomo
        const tagged = source => `${canonical}?mtm_campaign=share&mtm_source=${source}`;

        const links = {
            whatsapp: `https://wa.me/?text=${encodeURIComponent(title + '\n' + tagged('whatsapp'))}`,
            facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(tagged('facebook'))}`,
            telegram: `https://t.me/share/url?url=${encodeURIComponent(tagged('telegram'))}&text=${encodeURIComponent(title)}`
        };

        box.querySelectorAll('[data-share]').forEach(btn => {
            const kind = btn.dataset.share;
            if (links[kind]) btn.href = links[kind];
        });

        const copyBtn = box.querySelector('[data-share="copy"]');
        if (copyBtn) {
            const label = copyBtn.querySelector('.share-copy-label');
            copyBtn.addEventListener('click', async function () {
                const url = tagged('copy');
                // On phones, open the system share sheet when available
                if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
                    try { await navigator.share({ title, url }); } catch (e) { /* closed by user */ }
                    return;
                }
                try {
                    await navigator.clipboard.writeText(url);
                    copyBtn.classList.add('copied');
                    if (label) label.textContent = 'הקישור הועתק';
                    setTimeout(() => {
                        copyBtn.classList.remove('copied');
                        if (label) label.textContent = 'העתקת קישור';
                    }, 2500);
                } catch (e) {
                    window.prompt('העתיקו את הקישור:', url);
                }
            });
        }
    }

    // ========================================
    // CONTACT FORM (Netlify Forms)
    // ========================================

    function initContactForm() {
        const form = document.getElementById('contact-form');
        if (!form) return;
        const status = form.querySelector('.form-status');
        const button = form.querySelector('button[type="submit"]');

        form.addEventListener('submit', async function (e) {
            e.preventDefault();
            status.classList.remove('error');
            status.textContent = 'שולח…';
            button.disabled = true;
            try {
                const body = new URLSearchParams(new FormData(form)).toString();
                const res = await fetch('/', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                trackEvent('Contact', 'Submit', 'Contact Form');
                form.reset();
                status.textContent = 'תודה! ההודעה נשלחה, ואחזור אליכם בהקדם.';
            } catch (err) {
                status.classList.add('error');
                status.textContent = 'משהו השתבש בשליחה. נסו שוב בעוד רגע.';
            } finally {
                button.disabled = false;
            }
        });
    }

    // ========================================
    // SCROLL REVEAL ANIMATIONS
    // ========================================

    function initRevealOnScroll() {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (!('IntersectionObserver' in window)) return;

        const targets = document.querySelectorAll(
            '.recent-posts h2, .post-grid .post-card, .post-grid li, .see-all-container, .go-deeper-cta, .contact-method, .related-posts-header, .about-profile, .about-text p'
        );
        if (!targets.length) return;

        targets.forEach((el) => {
            el.classList.add('reveal-init');
            const parent = el.parentElement;
            if (parent && (parent.classList.contains('post-grid') || parent.classList.contains('contact-methods'))) {
                const siblings = Array.from(parent.children).filter(c => c.classList.contains('reveal-init'));
                const index = siblings.indexOf(el);
                el.style.transitionDelay = `${(index % 3) * 90}ms`;
            }
        });

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.remove('reveal-init');
                    entry.target.classList.add('reveal-in');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.05, rootMargin: '0px 0px -20px 0px' });

        targets.forEach(el => observer.observe(el));
    }

    // ========================================
    // READING PROGRESS BAR (article pages)
    // ========================================

    function initProgressBar() {
        const bar = document.querySelector('.progress-bar');
        if (!bar) return;
        // Only show on pages with an article
        const article = document.querySelector('main > article');
        if (!article) return;

        bar.classList.add('active');
        let ticking = false;

        function update() {
            const total = document.documentElement.scrollHeight - window.innerHeight;
            const progress = total > 0 ? Math.min(1, window.scrollY / total) : 0;
            bar.style.setProperty('--progress', progress.toFixed(4));
            ticking = false;
        }

        window.addEventListener('scroll', function () {
            if (!ticking) {
                requestAnimationFrame(update);
                ticking = true;
            }
        }, { passive: true });

        update();
    }

    // Run when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            init();
            handleStickyNav();
            initHamburgerMenu();
            initMatomoTracking();
            initShareButtons();
            initContactForm();
            initRevealOnScroll();
            initProgressBar();
        });
    } else {
        init();
        handleStickyNav();
        initHamburgerMenu();
        initMatomoTracking();
        initShareButtons();
        initContactForm();
        initRevealOnScroll();
        initProgressBar();
    }
})();