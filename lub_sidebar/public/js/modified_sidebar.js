/**
 * Global Workspace Sidebar – uses same code path as Frappe Workspace.
 * - Uses frappe.standard_pages["Workspaces"] method to create sidebar
 * - Renders sidebar independently so it appears on all pages
 * - Disables the original per-page sidebar so no overlapping.
 */
(function () {
	// ============================================================================
	// IGNORE LIST HANDLING - Clean Architecture (Loads Once)
	// ============================================================================
	
	// Load ignore list ONCE - static and stable
	var IGNORE_LIST = [];
	var IGNORE_LIST_LOADED = false;
	
	/**
	 * Load ignore list JSON file ONCE (asynchronously)
	 */
	function loadIgnoreList() {
		if (IGNORE_LIST_LOADED) return Promise.resolve();
		
		return fetch("/assets/lub_sidebar/ignore_list.json")
			.then(function(response) {
				if (!response.ok) throw new Error("Failed to load ignore list");
				return response.json();
			})
			.then(function(data) {
				IGNORE_LIST = data.ignore_urls || [];
				IGNORE_LIST_LOADED = true;
			})
			.catch(function(e) {
				console.warn("Failed to load sidebar ignore list:", e);
				IGNORE_LIST = []; // Default to empty list on error
				IGNORE_LIST_LOADED = true;
			});
	}
	
	/**
	 * Pure function to check if current route should be ignored
	 * Uses frappe.get_route() for bulletproof Frappe SPA detection
	 * @returns {boolean} - True if current route should be ignored
	 */
	function isIgnored() {
		if (!IGNORE_LIST.length) return false;
		
		// Use frappe.get_route() for bulletproof route detection
		var route = null;
		try {
			if (typeof frappe !== "undefined" && frappe.get_route) {
				route = frappe.get_route();
			}
		} catch (e) {
			// Frappe not ready or route not available
			return false;
		}
		
		if (!route || !route.length) return false;
		
		// For workspace routes like ["Workspaces", "Website"], check the second segment
		// For other routes like ["List", "Stock", "List"], check the second segment too
		// For direct routes like ["website"], check the first segment
		var segmentToCheck = "";
		
		if (route[0].toLowerCase() === "workspaces" && route.length > 1) {
			// Workspace route: ["Workspaces", "Website"] -> check "Website"
			segmentToCheck = route[1].toLowerCase();
		} else if (route.length > 1) {
			// Other multi-segment routes: ["List", "Stock", "List"] -> check "Stock"
			segmentToCheck = route[1].toLowerCase();
		} else {
			// Single segment route: ["website"] -> check "website"
			segmentToCheck = route[0].toLowerCase();
		}
		
		return IGNORE_LIST.includes(segmentToCheck);
	}
	
	// ============================================================================
	// SIDEBAR ENABLE/DISABLE LOGIC - Clean Separation
	// ============================================================================
	
	// Global state
	var SIDEBAR_DISABLED = false;
	var workspace_created = false; // Declare early so it's accessible everywhere
	
	/**
	 * Remove sidebar elements completely
	 */
	function removeSidebarElements() {
		var sidebarHolder = document.querySelector(".lub-global-sidebar-holder");
		if (sidebarHolder) sidebarHolder.remove();
		
		var sidebarWrapper = document.querySelector(".desk-with-global-sidebar");
		if (sidebarWrapper) {
			var bodyContent = sidebarWrapper.querySelector("#body");
			if (bodyContent && bodyContent.parentNode) {
				bodyContent.parentNode.replaceChild(bodyContent, sidebarWrapper);
			}
		}
		
		// Remove sidebar-related classes
		if (document.body) {
			document.body.classList.remove("lub-global-layout-done", "lub-workspace-edit-mode");
		}
	}
	
	/**
	 * Disable sidebar completely - clean state reset
	 */
	function disableSidebar() {
		console.log("🚫 Disabling sidebar...");
		SIDEBAR_DISABLED = true;
		
		// Remove sidebar elements
		removeSidebarElements();
		
		// Clean up workspace instance
		if (typeof frappe !== "undefined" && frappe.workspace) {
			try {
				if (frappe.workspace.wrapper) {
					frappe.workspace.wrapper.remove();
				}
				frappe.workspace = null;
				console.log("🗑️ Workspace instance destroyed");
			} catch (e) {
				console.log("Error destroying workspace:", e);
			}
		}
		
		// Reset flags
		workspace_created = false;
		
		// Update body classes
		if (document.body) {
			document.body.classList.add("lub-sidebar-disabled");
			document.body.classList.remove("lub-sidebar-enabled", "lub-global-layout-done");
		}
		
		console.log("✅ Sidebar disabled completely");
	}
	
	/**
	 * Enable sidebar - initialize if not already created
	 */
	function enableSidebar() {
		console.log("🔄 Enabling sidebar...");
		SIDEBAR_DISABLED = false;
		
		// Update body classes
		if (document.body) {
			document.body.classList.add("lub-sidebar-enabled");
			document.body.classList.remove("lub-sidebar-disabled");
		}
		
		// Always recreate the layout when enabling (since disableSidebar removes it)
		ensureGlobalLayout();
		
		// Force workspace recreation if it was destroyed
		if (!workspace_created || !frappe.workspace) {
			console.log("🏗️ Creating workspace...");
			workspace_created = false; // Reset flag to force recreation
			
			if (typeof init === "function") {
				init();
			}
			
			// Force workspace creation
			createGlobalWorkspace();
			workspace_created = true;
		}
		
		// Ensure sidebar is properly populated and visible
		setTimeout(function() {
			console.log("🔍 Checking sidebar visibility...");
			var $holder = getHolder();
			console.log("Holder found:", $holder.length > 0);
			
			if ($holder.length) {
				console.log("Sidebar sections:", $holder.find(".standard-sidebar-section").length);
			}
			
			ensureSidebarVisible();
			updateSelectedInSidebar();
			fixDropdownActiveState();
			updateSidebarToggleVisibility();
			
			// Remove Public/Personal labels
			if ($holder.length) {
				$holder.find(".standard-sidebar-section .standard-sidebar-label").remove();
			}
			
			// Ensure full width is always enabled
			if (frappe.ui.toolbar && frappe.ui.toolbar.set_fullwidth_if_enabled) {
				frappe.ui.toolbar.set_fullwidth_if_enabled();
			}
		}, 100);
		
		// Additional delayed check to ensure sidebar is fully populated
		setTimeout(function() {
			var $holder = getHolder();
			if ($holder.length && !$holder.find(".standard-sidebar-section").length) {
				console.log("⚠️ Sidebar not populated, forcing recreation...");
				createGlobalWorkspace();
				
				// Wait for workspace to initialize
				setTimeout(function() {
					if (frappe.workspace && frappe.workspace.make_sidebar) {
						frappe.workspace.make_sidebar();
					}
				}, 200);
			}
		}, 300);
	}
	
	/**
	 * Handle route change - SINGLE SOURCE OF TRUTH
	 * Called ONLY by frappe.router.on('change')
	 */
	function handleRouteChange() {
		// Debug logging (temporary)
		try {
			if (typeof frappe !== "undefined") {
				console.log("frappe route:", frappe.get_route_str());
				console.log("frappe route array:", frappe.get_route());
			}
			console.log("window path:", window.location.pathname);
		} catch (e) {
			console.log("Route debug error:", e);
		}
		
		// Check if route should be ignored using bulletproof Frappe method
		var shouldIgnore = isIgnored();
		
		console.log("Should ignore:", shouldIgnore, "Ignore list:", IGNORE_LIST);
		
		if (shouldIgnore) {
			console.log("🚫 Disabling sidebar for ignored route");
			disableSidebar();
		} else {
			console.log("✅ Enabling sidebar for allowed route");
			enableSidebar();
		}
		
		// Additional initialization for enabled routes (with delay to ensure DOM is ready)
		if (!shouldIgnore) {
			setTimeout(function() {
				// Ensure workspace edit mode observer is active
				observeWorkspaceEditMode();
				
				// Sync edit mode state
				syncEditModeToBody();
				
				// Toggle sortable and edit controls if workspace exists
				if (frappe.workspace) {
					toggleGlobalSidebarSortable(frappe.workspace);
					toggleSidebarEditControls(frappe.workspace);
				}
			}, 200);
		}
	}
	
	// ============================================================================
	// ROUTE CHANGE HANDLING - SINGLE SOURCE OF TRUTH
	// ============================================================================
	
	// Load ignore list FIRST, then set up route listener
	// This ensures we know if route is ignored before any initialization
	var INITIALIZATION_DEFERRED = true; // Flag to prevent early initialization
	
	loadIgnoreList().then(function() {
		// Set up Frappe router change listener - ONLY THIS ONE
		if (typeof frappe !== "undefined") {
			// Wait for router to be available
			if (frappe.router && frappe.router.on) {
				frappe.router.on('change', handleRouteChange);
			} else {
				// Router not ready yet, wait for frappe.ready
				if (typeof frappe.ready === "function") {
					frappe.ready(function() {
						if (frappe.router && frappe.router.on) {
							frappe.router.on('change', handleRouteChange);
						}
					});
				}
			}
		}
		
		// Handle initial route check after ignore list loads
		handleRouteChange();
		
		// Mark initialization as ready
		INITIALIZATION_DEFERRED = false;
		
		// If route is ignored, sidebar is already disabled via disableSidebar()
		// If route is NOT ignored, enableSidebar() was called which will initialize
	}).catch(function(e) {
		// If ignore list fails to load, continue normally (don't break the app)
		console.warn("Failed to load ignore list, continuing with sidebar:", e);
		INITIALIZATION_DEFERRED = false;
	});
	
	// IMPORTANT: All sidebar initialization code below will run
	// But each function checks SIDEBAR_DISABLED flag before doing anything
	// This ensures sidebar is disabled even if initialization code runs
	
	var GLOBAL_HOLDER_SEL = ".lub-global-sidebar-holder";
	var SIDEBAR_MARKER = "lub-workspace-sidebar-root";
	// workspace_created is declared above

	function ensureGlobalLayout() {
		// Check if sidebar is disabled before creating layout
		if (SIDEBAR_DISABLED) return;
		
		var $body = $("#body");
		if (!$body.length || $body.hasClass("lub-global-layout-done")) return;
		$body.addClass("lub-global-layout-done");
		var parent = $body.parent();
		$body.detach();
		var wrapper = $(
			'<div class="desk-with-global-sidebar" style="display: flex; width: 100%; min-height: 100%;">'
		);
		var holder = $(
			'<div class="lub-global-sidebar-holder list-sidebar overlay-sidebar hidden-xs hidden-sm" style="width: 240px; min-width: 240px; flex-shrink: 0; background: var(--bg-color, #fafbfc); border-right: 1px solid var(--border-color, #e2e8f0); overflow-y: auto;"></div>'
		);
		var pageArea = $('<div class="desk-page-area" style="flex: 1; min-width: 0;">');
		pageArea.append($body);
		wrapper.append(holder).append(pageArea);
		parent.append(wrapper);
		
		// Sidebar toggle button removed
		// createSidebarToggle();
	}
	
	/**
	 * Create sidebar toggle button with three lines icon
	 */
	function createSidebarToggle() {
		// Check if toggle button already exists
		if ($(".lub-sidebar-toggle-btn").length) return;
		
		// Create toggle button with three lines icon using Frappe's icon system
		var $toggleBtn = $('<button class="lub-sidebar-toggle-btn btn-reset" title="Toggle Sidebar Navigator" aria-label="Toggle Sidebar Navigator">');
		
		// Use Frappe's icon utility if available, otherwise use SVG directly
		if (frappe && frappe.utils && frappe.utils.icon) {
			$toggleBtn.html(frappe.utils.icon("es-line-align-justify", "md"));
		} else {
			$toggleBtn.html(
				'<svg class="es-icon icon-md" style="width: 20px; height: 20px;">' +
				'<use href="#es-line-align-justify"></use>' +
				'</svg>'
			);
		}
		
		// Add to navbar container (after navbar-brand for right side of logo)
		var $navbar = $(".navbar");
		if ($navbar.length) {
			var $navbarContainer = $navbar.find(".container").first();
			if ($navbarContainer.length) {
				// Insert after navbar-brand to position on right side of logo
				var $navbarBrand = $navbarContainer.find(".navbar-brand").first();
				if ($navbarBrand.length) {
					$toggleBtn.insertAfter($navbarBrand);
				} else {
					// If no brand, add after breadcrumbs or at the beginning
					var $breadcrumbs = $navbarContainer.find("#navbar-breadcrumbs").first();
					if ($breadcrumbs.length) {
						$toggleBtn.insertAfter($breadcrumbs);
					} else {
						$toggleBtn.prependTo($navbarContainer);
					}
				}
			} else {
				$toggleBtn.prependTo($navbar);
			}
		}
		
		// Load sidebar visibility state from localStorage
		var sidebarVisible = localStorage.getItem("lub-sidebar-visible");
		if (sidebarVisible === null) {
			sidebarVisible = "true"; // Default to visible
		}
		
		// Set initial state
		if (sidebarVisible === "false") {
			getHolder().hide();
			$toggleBtn.addClass("sidebar-hidden");
		} else {
			getHolder().show();
			$toggleBtn.removeClass("sidebar-hidden");
		}
		
		// Toggle on click
		$toggleBtn.on("click", function(e) {
			e.preventDefault();
			e.stopPropagation();
			toggleSidebar();
		});
	}
	
	/**
	 * Toggle sidebar visibility
	 */
	function toggleSidebar() {
		var $holder = getHolder();
		var $toggleBtn = $(".lub-sidebar-toggle-btn");
		
		if ($holder.length) {
			var isVisible = $holder.is(":visible");
			
			if (isVisible) {
				$holder.hide();
				$toggleBtn.addClass("sidebar-hidden");
				localStorage.setItem("lub-sidebar-visible", "false");
			} else {
				$holder.show();
				$toggleBtn.removeClass("sidebar-hidden");
				localStorage.setItem("lub-sidebar-visible", "true");
			}
		}
	}

	/**
	 * Override container has_sidebar so desk always reports sidebar when we have global sidebar.
	 * This keeps data-sidebar="1" on body (including list view) so the workspace navigator stays visible.
	 */
	function overrideContainerHasSidebar() {
		if (!frappe.views.Container) return;
		var Original = frappe.views.Container;
		if (Original.prototype._original_has_sidebar !== undefined) return;
		Original.prototype._original_has_sidebar = Original.prototype.has_sidebar;
		Original.prototype.has_sidebar = function () {
			// If sidebar is disabled, use original behavior
			if (SIDEBAR_DISABLED) {
				return Original.prototype._original_has_sidebar.apply(this, arguments);
			}
			if (getHolder().length) return true;
			return Original.prototype._original_has_sidebar.apply(this, arguments);
		};
	}

	function getHolder() {
		return $(GLOBAL_HOLDER_SEL);
	}

	var _prepare_container = null;

	/**
	 * Override prepare_container to use global holder instead of page's layout-side-section
	 * This is the SAME method used in Frappe, just changing WHERE the sidebar is attached
	 */
	function overrideWorkspacePrepareContainer() {
		if (!frappe.views.Workspace || _prepare_container) return;
		_prepare_container = frappe.views.Workspace.prototype.prepare_container;
		frappe.views.Workspace.prototype.prepare_container = function () {
			// Check if sidebar is disabled before preparing container
			if (SIDEBAR_DISABLED) return _prepare_container.apply(this, arguments);
			
			var $holder = getHolder();
			if (!$holder.length) return _prepare_container.apply(this, arguments);

			// Same structure as original: list-sidebar > desk-sidebar (same code path)
			var $pageSideSection = this.wrapper.find(".layout-side-section");
			var $existing = $holder.find("." + SIDEBAR_MARKER);
			if ($existing.length) {
				this.sidebar = $existing.find(".desk-sidebar").first();
			} else {
				var list_sidebar = $(
					'<div class="list-sidebar overlay-sidebar hidden-xs hidden-sm ' +
						SIDEBAR_MARKER +
						'">' +
						'<div class="desk-sidebar list-unstyled sidebar-menu"></div></div>'
				);
				list_sidebar.appendTo($holder);
				this.sidebar = list_sidebar.find(".desk-sidebar");
			}
			this.body = this.wrapper.find(".layout-main-section");
			if ($pageSideSection.length) $pageSideSection.addClass("lub-sidebar-placeholder");
			this.prepare_new_and_edit();
		};
	}

	/**
	 * Override build_sidebar_section to remove Public/Personal labels and dropdowns
	 */
	function overrideBuildSidebarSection() {
		if (!frappe.views.Workspace) return;
		var Original = frappe.views.Workspace.prototype;
		if (Original._original_build_sidebar_section !== undefined) return;
		
		Original._original_build_sidebar_section = Original.build_sidebar_section;
		Original.build_sidebar_section = function(category, root_pages) {
			// Call original method but remove the label after creation
			Original._original_build_sidebar_section.apply(this, arguments);
			
			// Remove the standard-sidebar-label (Public/Personal) from global sidebar only
			var $holder = getHolder();
			if ($holder.length) {
				$holder.find(".standard-sidebar-section .standard-sidebar-label").remove();
			}
		};
	}

	function overrideListFactory() {
		if (!frappe.views.ListFactory) return;
		var originalMake = frappe.views.ListFactory.prototype.make;
		frappe.views.ListFactory.prototype.make = function (route) {
			var desk = frappe.boot.desk_settings || {};
			var original = desk.list_sidebar;
			frappe.boot.desk_settings.list_sidebar = true;
			try {
				return originalMake.apply(this, arguments);
			} finally {
				frappe.boot.desk_settings.list_sidebar = original;
			}
		};
	}

	/**
	 * Override frappe.standard_pages["Workspaces"] to use the SAME method as Frappe
	 * This ensures the sidebar is created using the exact same code path on ALL pages
	 */
	function overrideStandardPagesWorkspaces() {
		if (!frappe.standard_pages || frappe.standard_pages["Workspaces"] === undefined) return;
		
		// Store original if not already stored
		if (!frappe.standard_pages._original_Workspaces) {
			frappe.standard_pages._original_Workspaces = frappe.standard_pages["Workspaces"];
		}
		
		// Override with our version that uses the same method
		frappe.standard_pages["Workspaces"] = function () {
			var wrapper = frappe.container.add_page("Workspaces");
			
			// Ensure route is available before calling make_app_page (which uses get_route_str)
			// If route isn't ready, temporarily set it to avoid errors
			try {
				var route = frappe.get_route && frappe.get_route();
				if (!route || !route.length) {
					// Route not initialized yet - temporarily set route for page creation
					if (frappe.router && frappe.router.set_route) {
						var currentRoute = frappe.router.get_route ? frappe.router.get_route() : null;
						frappe.router.set_route("Workspaces");
						// Will restore after page creation if needed
					}
				}
			} catch (e) {
				// Route not available - try to set it
				if (frappe.router && frappe.router.set_route) {
					frappe.router.set_route("Workspaces");
				}
			}
			
			frappe.ui.make_app_page({
				parent: wrapper,
				name: "Workspaces",
				title: __("Workspace"),
			});
			
			// Create Workspace instance - this will call prepare_container() which we've overridden
			// The override will attach sidebar to global holder instead of page's layout-side-section
			// setup_pages() is async and will call make_sidebar() when ready
			frappe.workspace = new frappe.views.Workspace(wrapper);
			
			// Bind show event (same as Frappe)
			$(wrapper).bind("show", function () {
				if (frappe.workspace && frappe.workspace.show) {
					frappe.workspace.show();
				}
			});
		};
	}

	/**
	 * Create Workspace on app load using the SAME method as Frappe
	 * This ensures sidebar is available on ALL pages, not just when Workspaces page is visited
	 */
	function createGlobalWorkspace() {
		// Check if sidebar is disabled before creating workspace
		if (SIDEBAR_DISABLED) return;
		
		if (!frappe.container || !frappe.container.add_page) return;
		
		// Check if workspace already exists and sidebar is populated
		var $holder = getHolder();
		if (frappe.workspace && $holder.length && $holder.find(".standard-sidebar-section").length) {
			workspace_created = true;
			return;
		}
		
		// If workspace doesn't exist or sidebar isn't populated, create/recreate it
		// This handles the case when reloading on a non-workspace page
		if (!frappe.pages["Workspaces"]) {
			// Page doesn't exist - create it normally
			if (frappe.standard_pages && frappe.standard_pages["Workspaces"]) {
				frappe.standard_pages["Workspaces"]();
				workspace_created = true;
			}
		} else {
			// Page exists but workspace might not - ensure workspace is created
			var wrapper = frappe.pages["Workspaces"];
			if (wrapper) {
				// Check if workspace instance exists
				if (!frappe.workspace) {
					// Ensure route is available before calling make_app_page
					try {
						var route = frappe.get_route && frappe.get_route();
						if (!route || !route.length) {
							if (frappe.router && frappe.router.set_route) {
								frappe.router.set_route("Workspaces");
							}
						}
					} catch (e) {
						// Route not available - try to set it
						if (frappe.router && frappe.router.set_route) {
							frappe.router.set_route("Workspaces");
						}
					}
					
					// Create workspace on existing page
					if (!frappe.ui.pages["Workspaces"]) {
						frappe.ui.make_app_page({
							parent: wrapper,
							name: "Workspaces",
							title: __("Workspace"),
						});
					}
					frappe.workspace = new frappe.views.Workspace(wrapper);
					$(wrapper).bind("show", function () {
						if (frappe.workspace && frappe.workspace.show) {
							frappe.workspace.show();
						}
					});
					workspace_created = true;
				} else if (!$holder.find(".standard-sidebar-section").length) {
					// Workspace exists but sidebar not populated - check if setup_pages completed
					if (frappe.workspace.public_pages !== undefined && frappe.workspace.private_pages !== undefined) {
						// Data is ready, just call make_sidebar
						if (frappe.workspace.make_sidebar && typeof frappe.workspace.make_sidebar === "function") {
							frappe.workspace.make_sidebar();
						}
					} else if (frappe.workspace.setup_pages && typeof frappe.workspace.setup_pages === "function") {
						// Data not ready, trigger setup_pages (async, will call make_sidebar when done)
						frappe.workspace.setup_pages();
					}
				}
			}
		}
	}

	function ensureSidebarVisible() {
		// Check if sidebar is disabled before showing
		if (SIDEBAR_DISABLED) return;
		
		var $holder = getHolder();
		if (!$holder.length) return;
		$holder.show().css({ visibility: "", display: "" });
		
		// If sidebar container exists but not populated, ensure workspace is created and populated
		var $sidebar = $holder.find(".desk-sidebar");
		if ($sidebar.length && !$holder.find(".standard-sidebar-section").length) {
			// First ensure workspace exists
			if (!frappe.workspace) {
				createGlobalWorkspace();
				// Wait for workspace to initialize (setup_pages is async)
				setTimeout(function() {
					if (frappe.workspace && frappe.workspace.public_pages !== undefined && frappe.workspace.private_pages !== undefined) {
						if (typeof frappe.workspace.make_sidebar === "function") {
							frappe.workspace.make_sidebar();
							// Hide edit controls if not in edit mode
							toggleSidebarEditControls(frappe.workspace);
						}
					}
				}, 500);
			} else {
				// Workspace exists - check if data is ready before calling make_sidebar
				if (frappe.workspace.public_pages !== undefined && frappe.workspace.private_pages !== undefined) {
					// Data is ready, safe to call make_sidebar
					if (typeof frappe.workspace.make_sidebar === "function") {
						frappe.workspace.make_sidebar();
						// Hide edit controls if not in edit mode
						toggleSidebarEditControls(frappe.workspace);
					}
				} else {
					// Data not ready yet - setup_pages is async and will call make_sidebar when done
					// Don't call make_sidebar directly here, wait for setup_pages to complete
					if (frappe.workspace.setup_pages && typeof frappe.workspace.setup_pages === "function") {
						frappe.workspace.setup_pages();
					}
				}
			}
		} else {
			// Sidebar already exists, ensure edit controls visibility is correct
			if (frappe.workspace) {
				toggleSidebarEditControls(frappe.workspace);
			}
		}
	}

	function updateSelectedInSidebar() {
		var $sidebar = getHolder().find(".desk-sidebar");
		if (!$sidebar.length) return;
		var route = frappe.get_route();
		
		// Get current workspace page name
		var currentPageName = null;
		var isPublic = true;
		if (route[0] === "Workspaces") {
			if (route[1] === "private" && route[2]) {
				currentPageName = route[2];
				isPublic = false;
			} else if (route[1]) {
				currentPageName = route[1];
				isPublic = true;
			}
		}
		
		if (!currentPageName) return;
		
		var slug = frappe.router.slug(currentPageName);
		$sidebar.find(".desk-sidebar-item").removeClass("selected");
		
		// Find and select the current page
		var $selectedContainer = null;
		$sidebar.find(".sidebar-item-container").each(function () {
			var name = $(this).attr("item-name");
			if (name && frappe.router.slug(name) === slug) {
				$selectedContainer = $(this);
				// Only select the direct child .desk-sidebar-item, not nested children
				$(this).children(".desk-sidebar-item").addClass("selected");
			}
		});
		
		// If a child workspace is selected, also select its parent
		if ($selectedContainer) {
			// Method 1: Check if this container is inside a .sidebar-child-item
			var $childItem = $selectedContainer.closest(".sidebar-child-item");
			if ($childItem.length) {
				// Find the parent sidebar-item-container that contains this child item
				var $parentContainer = $childItem.closest(".sidebar-item-container");
				if ($parentContainer.length && $parentContainer[0] !== $selectedContainer[0]) {
					// This is a child workspace, keep parent selected
					$parentContainer.children(".desk-sidebar-item").addClass("selected");
				}
			}
			
			// Method 2: Use workspace data to find parent if available
			if (frappe.workspace && frappe.workspace.public_pages && frappe.workspace.private_pages) {
				var pages = isPublic ? frappe.workspace.public_pages : frappe.workspace.private_pages;
				var currentPage = pages.find(function(p) {
					return frappe.router.slug(p.title) === slug;
				});
				
				if (currentPage && currentPage.parent_page) {
					// Find parent workspace in sidebar
					var parentSlug = frappe.router.slug(currentPage.parent_page);
					$sidebar.find(".sidebar-item-container").each(function () {
						var name = $(this).attr("item-name");
						if (name && frappe.router.slug(name) === parentSlug) {
							// Keep parent selected
							$(this).children(".desk-sidebar-item").addClass("selected");
						}
					});
				}
			}
		}
		
		// Fix dropdown active state - ensure parent stays selected when child is selected
		fixDropdownActiveState();
	}

	function syncEditModeToBody() {
		var $ws = $('.page-container[data-page-route^="Workspaces"] .layout-main-section.edit-mode');
		if ($ws.length) {
			document.body.classList.add("lub-workspace-edit-mode");
		} else {
			document.body.classList.remove("lub-workspace-edit-mode");
		}
	}

	function observeWorkspaceEditMode() {
		var container = document.querySelector(".desk-page-area");
		if (!container) return;
		var obs = new MutationObserver(function (mutations) {
			syncEditModeToBody();
			// Also check if edit-mode class changed and toggle sortable/edit controls
			mutations.forEach(function(mutation) {
				if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
					var target = mutation.target;
					if ($(target).hasClass('edit-mode') || $(target).closest('.edit-mode').length) {
						if (frappe.workspace) {
							toggleGlobalSidebarSortable(frappe.workspace);
							toggleSidebarEditControls(frappe.workspace);
						}
					} else if ($(target).hasClass('layout-main-section')) {
						// Check if edit-mode was removed
						if (!$(target).hasClass('edit-mode') && frappe.workspace) {
							toggleGlobalSidebarSortable(frappe.workspace);
							toggleSidebarEditControls(frappe.workspace);
						}
					}
				}
			});
		});
		obs.observe(container, { subtree: true, attributes: true, attributeFilter: ["class"] });
		// REMOVED: page-change handler - only mutation observer handles edit mode changes
		syncEditModeToBody();
	}

	/**
	 * Toggle sortable on global sidebar holder based on workspace edit_mode
	 * Enables SortableJS when edit_mode === true, destroys when false
	 */
	function toggleGlobalSidebarSortable(workspace) {
		var $holder = getHolder();
		if (!$holder.length) return;
		
		// Read workspace.edit_mode - check if property exists, otherwise derive from body class
		var edit_mode = false;
		if (workspace.edit_mode !== undefined) {
			edit_mode = workspace.edit_mode;
		} else if (workspace.body && workspace.body.hasClass) {
			edit_mode = workspace.body.hasClass("edit-mode");
		}
		
		// Toggle sortable based on edit_mode
		if (edit_mode === true) {
			// Enable sortable on global sidebar holder
			$holder.find(".nested-container").each(function() {
				var container = this;
				// Check if SortableJS instance already exists
				var existingInstance = typeof Sortable !== 'undefined' ? Sortable.get(container) : null;
				if (!existingInstance && typeof Sortable !== 'undefined') {
					// Create new SortableJS instance with same config as Frappe
					new Sortable(container, {
						handle: ".drag-handle",
						draggable: ".sidebar-item-container.is-draggable",
						group: "nested",
						animation: 150,
						fallbackOnBody: true,
						swapThreshold: 0.65,
						onEnd: function(evt) {
							if (frappe.workspace && frappe.workspace.prepare_sorted_sidebar) {
								var is_public = $(evt.item).attr("item-public") == "1";
								frappe.workspace.prepare_sorted_sidebar(is_public);
								if (frappe.workspace.update_sorted_sidebar) {
									frappe.workspace.update_sorted_sidebar();
								}
							}
						}
					});
				}
			});
		} else {
			// Destroy sortable when edit_mode is false
			$holder.find(".nested-container").each(function() {
				var container = this;
				// Destroy SortableJS instance if it exists
				if (typeof Sortable !== 'undefined') {
					var sortableInstance = Sortable.get(container);
					if (sortableInstance) {
						sortableInstance.destroy();
					}
				}
			});
		}
	}

	/**
	 * Toggle visibility of edit buttons and drag handles based on edit_mode
	 */
	function toggleSidebarEditControls(workspace) {
		var $holder = getHolder();
		if (!$holder.length) return;
		
		// Read workspace.edit_mode
		var edit_mode = false;
		if (workspace.edit_mode !== undefined) {
			edit_mode = workspace.edit_mode;
		} else if (workspace.body && workspace.body.hasClass) {
			edit_mode = workspace.body.hasClass("edit-mode");
		}
		
		// Show/hide drag handles and edit buttons based on edit_mode
		if (edit_mode === true) {
			$holder.find(".drag-handle").show();
			$holder.find(".setting-btn").show();
			$holder.find(".duplicate-page").show();
			$holder.find(".unhide-workspace-btn").show();
			$holder.find(".show-in-edit-mode").show();
		} else {
			$holder.find(".drag-handle").hide();
			$holder.find(".setting-btn").hide();
			$holder.find(".duplicate-page").hide();
			$holder.find(".unhide-workspace-btn").hide();
			$holder.find(".show-in-edit-mode").hide();
		}
	}

	/**
	 * Patch toggle_edit to enable/disable sortable on global sidebar holder
	 * Enables SortableJS when edit_mode === true, destroys when false
	 */
	function overrideWorkspaceToggleEdit() {
		if (!frappe.views.Workspace) return;
		
		// Store original toggle_edit if it exists
		var Original = frappe.views.Workspace.prototype;
		var _original_toggle_edit = Original.toggle_edit;
		
		// Override toggle_edit method
		Original.toggle_edit = function() {
			// Call original method if it exists
			if (_original_toggle_edit && typeof _original_toggle_edit === 'function') {
				_original_toggle_edit.apply(this, arguments);
			}
			
			// After original runs, toggle sortable and edit controls on global sidebar
			toggleGlobalSidebarSortable(this);
			toggleSidebarEditControls(this);
		};
		
		// Override show_sidebar_actions to control visibility of edit controls
		var _original_show_sidebar_actions = Original.show_sidebar_actions;
		if (_original_show_sidebar_actions) {
			Original.show_sidebar_actions = function() {
				_original_show_sidebar_actions.apply(this, arguments);
				// Enable sortable and show edit controls when sidebar actions are shown (edit mode)
				// Use setTimeout to ensure edit-mode class is set
				setTimeout(function() {
					toggleGlobalSidebarSortable(this);
					toggleSidebarEditControls(this);
				}.bind(this), 50);
			};
		}
		
		// Override add_sidebar_actions to conditionally add drag handles based on edit_mode
		var _original_add_sidebar_actions = Original.add_sidebar_actions;
		if (_original_add_sidebar_actions) {
			Original.add_sidebar_actions = function(item, sidebar_control, is_new) {
				// Read edit_mode before calling original
				var edit_mode = false;
				if (this.edit_mode !== undefined) {
					edit_mode = this.edit_mode;
				} else if (this.body && this.body.hasClass) {
					edit_mode = this.body.hasClass("edit-mode");
				}
				
				// Call original method
				_original_add_sidebar_actions.apply(this, arguments);
				
				// Hide controls if not in edit mode
				if (!edit_mode) {
					var $control = $(sidebar_control);
					$control.find(".drag-handle").hide();
					$control.find(".setting-btn").hide();
					$control.find(".duplicate-page").hide();
					$control.find(".unhide-workspace-btn").hide();
				}
			};
		}
	}

	/**
	 * Override full width setting to always be enabled
	 */
	function overrideFullWidth() {
		// Override localStorage to always return true
		var originalGetItem = Storage.prototype.getItem;
		Storage.prototype.getItem = function(key) {
			if (key === "container_fullwidth") {
				return "true";
			}
			return originalGetItem.apply(this, arguments);
		};
		
		// Override setItem to prevent setting container_fullwidth to false
		var originalSetItem = Storage.prototype.setItem;
		Storage.prototype.setItem = function(key, value) {
			if (key === "container_fullwidth" && value === "false") {
				value = "true";
			}
			return originalSetItem.apply(this, arguments);
		};
		
		// Set localStorage to true immediately
		localStorage.setItem("container_fullwidth", "true");
		
		// Override frappe.ui.toolbar methods if available
		if (frappe.ui && frappe.ui.toolbar) {
			var Original = frappe.ui.toolbar;
			if (Original._original_set_fullwidth_if_enabled === undefined) {
				Original._original_set_fullwidth_if_enabled = Original.set_fullwidth_if_enabled;
				Original.set_fullwidth_if_enabled = function() {
					// Always set full-width class, ignore localStorage
					$(document.body).addClass("full-width");
					// Also set localStorage to true so toggle button shows correct state
					localStorage.setItem("container_fullwidth", "true");
				};
			}
			
			// Override toggle_full_width to prevent toggling off
			if (Original._original_toggle_full_width === undefined) {
				Original._original_toggle_full_width = Original.toggle_full_width;
				Original.toggle_full_width = function() {
					// Always keep full width enabled, don't allow toggling off
					localStorage.setItem("container_fullwidth", "true");
					frappe.ui.toolbar.set_fullwidth_if_enabled();
					$(document.body).trigger("toggleFullWidth");
				};
			}
		}
		
		// Also override Application.set_fullwidth_if_enabled if it exists
		if (frappe.app && frappe.app.set_fullwidth_if_enabled) {
			var AppOriginal = frappe.app;
			if (AppOriginal._original_set_fullwidth_if_enabled === undefined) {
				AppOriginal._original_set_fullwidth_if_enabled = AppOriginal.set_fullwidth_if_enabled;
				AppOriginal.set_fullwidth_if_enabled = function() {
					// Call toolbar method which is now overridden
					if (frappe.ui.toolbar && frappe.ui.toolbar.set_fullwidth_if_enabled) {
						frappe.ui.toolbar.set_fullwidth_if_enabled();
					}
				};
			}
		}
		
		// Immediately set full-width class on body
		$(document.body).addClass("full-width");
	}

	// Setup overrides first - must be before frappe.ready
	overrideWorkspacePrepareContainer();
	overrideBuildSidebarSection();
	overrideListFactory();
	overrideContainerHasSidebar();
	overrideWorkspaceToggleEdit();
	overrideFullWidth();

	// Override standard_pages["Workspaces"] as early as possible
	// This ensures whenever Frappe tries to create Workspaces page, it uses our version
	if (typeof frappe !== 'undefined' && frappe.standard_pages) {
		overrideStandardPagesWorkspaces();
	}

	function init() {
		// Check if sidebar is disabled before initializing
		if (SIDEBAR_DISABLED || INITIALIZATION_DEFERRED) {
			return; // Exit early if route should be ignored or still loading
		}
		
		// Core initialization
		ensureGlobalLayout();
		createGlobalWorkspace();
		
		// Ensure full width is always enabled
		if (frappe.ui.toolbar && frappe.ui.toolbar.set_fullwidth_if_enabled) {
			frappe.ui.toolbar.set_fullwidth_if_enabled();
		}
	}

	if ($("#body").length) ensureGlobalLayout();

	// Override standard_pages as soon as frappe is available
	if (typeof frappe !== 'undefined') {
		overrideStandardPagesWorkspaces();
	} else {
		// Wait for frappe to be defined
		$(document).on('frappe-ready', overrideStandardPagesWorkspaces);
	}

	// REMOVED: frappe.after_ajax completely - causes race conditions
	// Only frappe.router.on('change') handles route changes now
	
		// REMOVED: page-change handler completely - causes duplicate initialization
	// Only frappe.router.on('change') handles route changes now
	
	// Hook into Frappe's full width toggle to prevent disabling
	$(document).on("toggleFullWidth", function() {
		// Immediately re-enable full width if it was toggled off
		setTimeout(function() {
			if (frappe.ui.toolbar && frappe.ui.toolbar.set_fullwidth_if_enabled) {
				frappe.ui.toolbar.set_fullwidth_if_enabled();
			}
		}, 10);
	});

	/**
	 * Check if filters exist in the sidebar and show/hide the sidebar toggle button accordingly
	 */
	function updateSidebarToggleVisibility() {
		var $toggleBtn = $(".page-head .sidebar-toggle-btn");
		if (!$toggleBtn.length) return;

		// Check if there are filters in the sidebar
		var hasFilters = false;
		
		// Check for filter sections in the sidebar
		var $sidebar = $(".layout-side-section");
		if ($sidebar.length && $sidebar.is(":visible")) {
			// Check for filter pills
			var $filterPills = $sidebar.find(".filter-pill, .list-sidebar-button.filter-pill");
			if ($filterPills.length > 0 && $filterPills.is(":visible")) {
				hasFilters = true;
			}
			
			// Check for group by pills
			if (!hasFilters) {
				var $groupByPills = $sidebar.find(".group-by-pill");
				if ($groupByPills.length > 0 && $groupByPills.is(":visible")) {
					hasFilters = true;
				}
			}
			
			// Check for tags
			if (!hasFilters) {
				var $tagPreview = $sidebar.find(".list-tag-preview");
				if ($tagPreview.length && $tagPreview.text().trim() !== "" && $tagPreview.is(":visible")) {
					hasFilters = true;
				}
			}
			
			// Check for saved filters
			if (!hasFilters) {
				var $savedFilters = $sidebar.find(".list-filters .list-link");
				if ($savedFilters.length > 0 && $savedFilters.is(":visible")) {
					hasFilters = true;
				}
			}
		}

		// Also check for filter button/selector in the page (list view filters)
		if (!hasFilters) {
			var $filterSelector = $(".filter-selector");
			if ($filterSelector.length && $filterSelector.is(":visible")) {
				// Check if filter button shows active filters
				var $filterButton = $filterSelector.find(".filter-button");
				if ($filterButton.length) {
					var filterCount = $filterButton.find(".filter-label").text();
					if (filterCount && parseInt(filterCount) > 0) {
						hasFilters = true;
					}
				}
			}
		}

		// Also check if sidebar has any filter-related content
		if (!hasFilters) {
			var $filterSection = $(".layout-side-section .filter-section");
			if ($filterSection.length && $filterSection.is(":visible")) {
				// Check if filter section has any visible content
				var $filterContent = $filterSection.find(".list-group-by, .list-tags, .list-filters");
				if ($filterContent.length > 0) {
					hasFilters = true;
				}
			}
		}

		// Toggle visibility based on filter presence
		if (hasFilters) {
			$toggleBtn.addClass("has-filters");
		} else {
			$toggleBtn.removeClass("has-filters");
		}
	}

	// REMOVED: page-change handler for sidebar toggle - not needed with clean architecture

	// Update sidebar toggle visibility when filters change
	$(document).on("list-update filter-change toggleListSidebar toggleSidebar", function() {
		setTimeout(updateSidebarToggleVisibility, 300);
	});

	// REMOVED: frappe.after_ajax for initial check - not needed with clean architecture

	/**
	 * Fix active state for dropdown items:
	 * 1. Keep parent selected when child is selected (parent stays active)
	 * 2. Remove selected class from children when parent is selected (only parent active, not children)
	 */
	function fixDropdownActiveState() {
		var $holder = getHolder();
		if (!$holder.length) return;

		// Find all selected child items (nested sidebar-item-container)
		$holder.find(".sidebar-item-container .sidebar-item-container .desk-sidebar-item.selected").each(function() {
			var $selectedChild = $(this);
			// Find the parent sidebar-item-container (the one containing this child)
			var $parentContainer = $selectedChild.closest(".sidebar-item-container").parent(".sidebar-item-container");
			
			// If parent exists, ensure it stays selected (don't remove it)
			if ($parentContainer.length) {
				var $parentItem = $parentContainer.find("> .desk-sidebar-item");
				// Keep parent selected when child is selected
				$parentItem.addClass("selected");
			}
		});

		// Find all selected parent items that have children
		// Only remove child selection if parent was clicked directly (not via child navigation)
		$holder.find(".sidebar-item-container:has(.sidebar-item-container) > .desk-sidebar-item.selected").each(function() {
			var $selectedParent = $(this);
			var $parentContainer = $selectedParent.closest(".sidebar-item-container");
			
			// Check if any child is also selected - if so, keep both selected
			var $selectedChildren = $parentContainer.find(".sidebar-item-container .desk-sidebar-item.selected");
			if ($selectedChildren.length === 0) {
				// No child is selected, so this is a direct parent click - remove child selections
				// But actually, we want to keep parent selected even when navigating to children
				// So we don't remove anything here
			}
		});
	}

	// REMOVED: page-change handler for dropdown state - not needed with clean architecture
})();
