/**
 * Workspace header tabs – two-row layout.
 * Row 1: [Shortcuts] (active by default) | [Card1] | [Card2] | ...
 * Row 2: When Shortcuts selected → shortcut tabs (click → route). When a Card selected → that card's links (click → route).
 *
 * How workspace cards/links are decided:
 * - Row 1 card names come from workspace.content (blocks with type "card" and data.card_name).
 * - Shortcuts for the "Shortcuts" tab come from page_data.shortcuts.items.
 * - Sub-tabs for each card come from page_data.cards.items (label + links[]).
 */
(function () {
	"use strict";

	function routeForShortcut(payload) {
		if (payload.link_to == null) return;
		var route = frappe.utils.generate_route && frappe.utils.generate_route({
			name: payload.link_to,
			type: payload.type || "DocType",
			route: payload.route,
			is_query_report: payload.is_query_report,
			doc_view: payload.doc_view,
			kanban_board: payload.kanban_board,
			report_ref_doctype: payload.report_ref_doctype,
		});
		if (route) frappe.set_route(route);
	}

	function routeForCardLink(payload) {
		if (payload.link_to == null) return;
		var route = frappe.utils.generate_route && frappe.utils.generate_route({
			name: payload.link_to,
			type: payload.link_type || "DocType",
			is_query_report: payload.is_query_report,
			report_ref_doctype: payload.report_ref_doctype,
			doctype: payload.doctype,
		});
		if (route) frappe.set_route(route);
	}

	function getRouteStrForShortcut(item) {
		if (!item || item.link_to == null) return "";
		var r = frappe.utils.generate_route && frappe.utils.generate_route({
			name: item.link_to,
			type: item.type || "DocType",
			route: item.route,
			is_query_report: item.is_query_report,
			doc_view: item.doc_view,
			kanban_board: item.kanban_board,
			report_ref_doctype: item.report_ref_doctype,
		});
		return r ? (typeof r === "string" ? r : (frappe.get_route_str ? frappe.get_route_str(r) : "")) : "";
	}

	function getRouteStrForCardLink(link) {
		if (!link || link.link_to == null) return "";
		var r = frappe.utils.generate_route && frappe.utils.generate_route({
			name: link.link_to,
			type: link.link_type || "DocType",
			is_query_report: link.is_query_report,
			report_ref_doctype: link.report_ref_doctype,
			doctype: link.doctype,
		});
		return r ? (typeof r === "string" ? r : (frappe.get_route_str ? frappe.get_route_str(r) : "")) : "";
	}

	function routeStrNormalize(s) {
		return (s || "").split("?")[0].toLowerCase().replace(/^\/+|\/+$/g, "");
	}

	function currentRouteMatchesTarget(targetRouteStr, currentRouteStr, currentNorm) {
		if (!targetRouteStr) return false;
		var tNorm = routeStrNormalize(targetRouteStr);
		return tNorm === currentNorm || currentRouteStr === targetRouteStr || currentNorm.endsWith("/" + tNorm) || tNorm.endsWith("/" + currentNorm);
	}

	/**
	 * Build the two-row header into $titleArea. Used on workspace pages and on all other pages (with "father" workspace context).
	 * @param {jQuery} $titleArea - .title-area element to inject into
	 * @param {Object} opts - { workspaceName, isPublic, pageData, contentCards (optional; if null, derived from pageData.cards.items), workspace (optional; for workspace page click) }
	 */
	function buildHeaderInto($titleArea, opts) {
		if (!$titleArea || !$titleArea.length || !opts || !opts.pageData) return;
		var page_data = opts.pageData;
		var workspaceName = opts.workspaceName || __("Workspace");
		var isPublic = opts.isPublic !== false;
		var shortcutItems = (page_data.shortcuts && page_data.shortcuts.items) ? page_data.shortcuts.items : [];
		var cards = (page_data.cards && page_data.cards.items) ? page_data.cards.items : [];
		var contentCards = opts.contentCards;
		if (!contentCards && cards.length) {
			contentCards = cards
				.filter(function (c) {
					var name = (c.label || "").trim();
					return name !== "Custom Documents" && name !== "Custom Reports";
				})
				.map(function (c) { return { data: { card_name: c.label } }; });
		}
		contentCards = contentCards || [];

		var currentRouteStr = (frappe.get_route_str && frappe.get_route_str()) || "";
		var currentNorm = routeStrNormalize(currentRouteStr);
		var activeMainTab = "shortcuts";
		var activeShortcutIndex = -1;
		var activeCardName = null;
		var activeCardLinkIndex = -1;

		// Prefer the card (original) tab when the route matches both a card link and a shortcut,
		// so the tab you opened from (e.g. Buying) stays active instead of switching to Shortcuts.
		for (var ci = 0; ci < contentCards.length; ci++) {
			var cName = contentCards[ci].data && contentCards[ci].data.card_name ? contentCards[ci].data.card_name : contentCards[ci].label;
			var cardData = cards.find(function (c) {
				var cl = c && c.label;
				var t = typeof cName === "string" ? cName : "";
				return cl === t || (typeof __(t) === "string" && __(t) === cl);
			});
			var links = (cardData && cardData.links) ? cardData.links : [];
			for (var li = 0; li < links.length; li++) {
				if (currentRouteMatchesTarget(getRouteStrForCardLink(links[li]), currentRouteStr, currentNorm)) {
					activeMainTab = "card";
					activeCardName = cName;
					activeCardLinkIndex = li;
					break;
				}
			}
			if (activeMainTab === "card") break;
		}
		// If no card link matched, check shortcuts; default remains Shortcuts when nothing matches.
		if (activeMainTab === "shortcuts") {
			for (var si = 0; si < shortcutItems.length; si++) {
				if (currentRouteMatchesTarget(getRouteStrForShortcut(shortcutItems[si]), currentRouteStr, currentNorm)) {
					activeShortcutIndex = si;
					break;
				}
			}
		}

		$titleArea.find(".lub-wht-container").remove();

		var $container = $('<div class="lub-wht-container"></div>');
		if (!opts.workspace) $container.addClass("lub-wht-on-page");
		var $row1 = $('<div class="lub-wht-row1 flex align-center"></div>');

		if (shortcutItems.length > 0) {
			var $shortcutsTab = $('<button type="button" class="lub-wht-tab btn-reset" data-tab="shortcuts"></button>');
			if (activeMainTab === "shortcuts") $shortcutsTab.addClass("active");
			$shortcutsTab.text(__("Shortcuts"));
			$shortcutsTab.on("click", function (e) {
				e.preventDefault();
				$row1.find(".lub-wht-tab").removeClass("active");
				$(this).addClass("active");
				var $scroll = $row2.find(".lub-wht-row2-scroll");
				$scroll.empty();
				$row2.removeClass("hide");
				shortcutItems.forEach(function (item) {
					var label = (item.label != null ? item.label : item.link_to) || "";
					var $st = $('<button type="button" class="lub-wht-row2-tab btn-reset"></button>');
					$st.text(typeof label === "string" ? label : __(label));
					$st.data("payload", item);
					$st.on("click", function () { routeForShortcut($(this).data("payload")); });
					$scroll.append($st);
				});
				$row2.trigger("lub-wht-row2-update");
			});
			$row1.append($shortcutsTab);
		}

		function findCardLinks(name) {
			var t = typeof name === "string" ? name : "";
			var card = cards.find(function (c) {
				var cl = c && c.label;
				return cl === t || (typeof __(t) === "string" && __(t) === cl) || (cl && frappe.utils && frappe.utils.unescape_html(cl) === frappe.utils.unescape_html(t));
			});
			return (card && card.links) ? card.links : [];
		}

		contentCards.forEach(function (block) {
			var cardName = block.data && block.data.card_name ? block.data.card_name : block.label;
			if (!cardName) return;
			var links = findCardLinks(cardName);
			var $cardTab = $('<button type="button" class="lub-wht-tab btn-reset" data-tab="card" data-card-name="' + (cardName || "").replace(/"/g, "&quot;") + '"></button>');
			if (activeMainTab === "card" && activeCardName === cardName) $cardTab.addClass("active");
			$cardTab.text(__(cardName));
			$cardTab.on("click", function (e) {
				e.preventDefault();
				$row1.find(".lub-wht-tab").removeClass("active");
				$(this).addClass("active");
				var $scroll = $row2.find(".lub-wht-row2-scroll");
				$scroll.empty();
				$row2.removeClass("hide");
				links.forEach(function (link) {
					var label = (link.label != null ? link.label : link.link_to) || "";
					var $lt = $('<button type="button" class="lub-wht-row2-tab btn-reset"></button>');
					$lt.text(typeof label === "string" ? label : __(label));
					$lt.data("payload", link);
					$lt.on("click", function () { routeForCardLink($(this).data("payload")); });
					$scroll.append($lt);
				});
				$row2.trigger("lub-wht-row2-update");
			});
			$row1.append($cardTab);
		});

		$container.append($row1);

		// Row 2: wrapper (relative) > scroll inner (overflow) + fade gradients + arrow buttons
		var $row2 = $('<div class="lub-wht-row2 hide"></div>');
		var $row2Scroll = $('<div class="lub-wht-row2-scroll flex align-center" role="region" aria-label="Sub-tabs" tabindex="0"></div>');
		$row2.append($row2Scroll);
		$row2.append($('<div class="lub-wht-row2-fade lub-wht-row2-fade-left" aria-hidden="true"></div>'));
		$row2.append($('<div class="lub-wht-row2-fade lub-wht-row2-fade-right" aria-hidden="true"></div>'));
		var arrowSvgLeft = '<svg class="es-icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
		var arrowSvgRight = '<svg class="es-icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';
		var $arrowLeft = $('<button type="button" class="lub-wht-row2-arrow lub-wht-row2-arrow-left btn-reset" aria-label="Scroll sub-tabs left" tabindex="-1">' + arrowSvgLeft + '</button>');
		var $arrowRight = $('<button type="button" class="lub-wht-row2-arrow lub-wht-row2-arrow-right btn-reset" aria-label="Scroll sub-tabs right" tabindex="-1">' + arrowSvgRight + '</button>');
		$row2.append($arrowLeft).append($arrowRight);

		if (activeMainTab === "shortcuts" && shortcutItems.length > 0) {
			$row2.removeClass("hide");
			shortcutItems.forEach(function (item, idx) {
				var label = (item.label != null ? item.label : item.link_to) || "";
				var $st = $('<button type="button" class="lub-wht-row2-tab btn-reset"></button>');
				$st.text(typeof label === "string" ? label : __(label));
				$st.data("payload", item);
				if (idx === activeShortcutIndex) $st.addClass("active");
				$st.on("click", function () { routeForShortcut($(this).data("payload")); });
				$row2Scroll.append($st);
			});
		} else if (activeMainTab === "card" && activeCardName) {
			var activeLinks = findCardLinks(activeCardName);
			$row2.removeClass("hide");
			activeLinks.forEach(function (link, idx) {
				var label = (link.label != null ? link.label : link.link_to) || "";
				var $lt = $('<button type="button" class="lub-wht-row2-tab btn-reset"></button>');
				$lt.text(typeof label === "string" ? label : __(label));
				$lt.data("payload", link);
				if (idx === activeCardLinkIndex) $lt.addClass("active");
				$lt.on("click", function () { routeForCardLink($(this).data("payload")); });
				$row2Scroll.append($lt);
			});
		}

		$container.append($row2);
		setupRow2Scroll($row2);
		$row2.on("lub-wht-row2-update", function () { setupRow2Scroll($(this)); });
		$titleArea.append($container);
	}

	var ROW2_SCROLL_STEP = 200;

	function setupRow2Scroll($row2) {
		var $scroll = $row2.find(".lub-wht-row2-scroll");
		var $left = $row2.find(".lub-wht-row2-arrow-left");
		var $right = $row2.find(".lub-wht-row2-arrow-right");
		var $fadeLeft = $row2.find(".lub-wht-row2-fade-left");
		var $fadeRight = $row2.find(".lub-wht-row2-fade-right");
		var el = $scroll[0];
		if (!el) return;

		function updateArrows() {
			if (!$row2.is(":visible")) return;
			var overflow = el.scrollWidth > el.clientWidth;
			$left.toggleClass("visible", overflow).attr("aria-hidden", overflow ? "false" : "true");
			$right.toggleClass("visible", overflow).attr("aria-hidden", overflow ? "false" : "true");
			$fadeLeft.toggleClass("visible", overflow && el.scrollLeft > 0);
			$fadeRight.toggleClass("visible", overflow && el.scrollLeft + el.clientWidth < el.scrollWidth);
			$left.prop("disabled", !overflow || el.scrollLeft <= 0);
			$right.prop("disabled", !overflow || el.scrollLeft + el.clientWidth >= el.scrollWidth);
		}

		$row2.data("lubWhtUpdateArrows", updateArrows);
		$scroll.off("scroll.lubwht").on("scroll.lubwht", updateArrows);
		$left.off("click.lubwht").on("click.lubwht", function () {
			if (this.disabled) return;
			el.scrollBy({ left: -ROW2_SCROLL_STEP, behavior: "smooth" });
		});
		$right.off("click.lubwht").on("click.lubwht", function () {
			if (this.disabled) return;
			el.scrollBy({ left: ROW2_SCROLL_STEP, behavior: "smooth" });
		});
		$scroll.off("keydown.lubwht").on("keydown.lubwht", function (e) {
			if (e.key === "ArrowLeft") { e.preventDefault(); el.scrollBy({ left: -ROW2_SCROLL_STEP, behavior: "smooth" }); }
			if (e.key === "ArrowRight") { e.preventDefault(); el.scrollBy({ left: ROW2_SCROLL_STEP, behavior: "smooth" }); }
		});
		if (!$(document).data("lubWhtRow2ResizeBound")) {
			$(document).data("lubWhtRow2ResizeBound", true);
			$(window).on("resize.lubwht-row2", function () {
				$(".lub-wht-row2").each(function () {
					var fn = $(this).data("lubWhtUpdateArrows");
					if (fn) fn();
				});
			});
		}
		updateArrows();
		setTimeout(updateArrows, 50);
	}

	function buildWorkspaceHeaderTabs(workspace) {
		if (!workspace || !workspace.wrapper || !workspace._page || !workspace.content) return;
		var page_data = workspace.page_data;
		if (!page_data) return;
		var $pageHead = workspace.wrapper.find(".page-head");
		if (!$pageHead.length) return;
		var $titleArea = $pageHead.find(".title-area").first();
		if (!$titleArea.length) return;

		var contentCards = workspace.content.filter(function (b) {
			if (b.type !== "card" || !b.data || !b.data.card_name) return false;
			var name = (b.data.card_name || "").trim();
			return name !== "Custom Documents" && name !== "Custom Reports";
		});

		buildHeaderInto($titleArea, {
			workspaceName: workspace._page.title || workspace._page.name,
			isPublic: workspace._page.public,
			pageData: page_data,
			contentCards: contentCards,
			workspace: workspace,
		});
	}

	function overrideWorkspaceShowPage() {
		if (!frappe.views || !frappe.views.Workspace || frappe.views.Workspace.prototype._lubWhtWrapped) return;
		var orig = frappe.views.Workspace.prototype.show_page;
		frappe.views.Workspace.prototype.show_page = async function (page) {
			await orig.apply(this, arguments);
			buildWorkspaceHeaderTabs(this);
		};
		frappe.views.Workspace.prototype._lubWhtWrapped = true;
	}

	/**
	 * On non-workspace pages: show enhanced header with "father" workspace context (last-visited workspace).
	 * Tree-like: current page is under that workspace, so we show its tabs.
	 */
	function tryInjectContextWorkspaceHeader() {
		var route = frappe.get_route && frappe.get_route();
		if (route && (route[0] === "Workspace" || route[0] === "Workspaces")) return;
		var name = localStorage.getItem("current_page");
		var isPublic = localStorage.getItem("is_current_page_public") !== "false";
		if (!name && frappe.boot && frappe.boot.user && frappe.boot.user.default_workspace) {
			name = frappe.boot.user.default_workspace.title || frappe.boot.user.default_workspace.name;
			isPublic = frappe.boot.user.default_workspace.public !== false;
		}
		if (!name && frappe.workspace && frappe.workspace.public_pages && frappe.workspace.public_pages.length) {
			name = frappe.workspace.public_pages[0].name || frappe.workspace.public_pages[0].title;
			isPublic = true;
		}
		if (!name) return;
		var $titleArea = $(".page-head:visible .title-area").first();
		if (!$titleArea.length) $titleArea = $(".page-head .title-area").first();
		if (!$titleArea.length) return;
		frappe.call({
			method: "frappe.desk.desktop.get_desktop_page",
			args: { page: { name: name, title: name, public: isPublic } },
			callback: function (r) {
				if (r.message && $titleArea.length) {
					buildHeaderInto($titleArea, {
						workspaceName: name,
						isPublic: isPublic,
						pageData: r.message,
						contentCards: null,
						workspace: null,
					});
				}
			},
		});
	}

	function init() {
		overrideWorkspaceShowPage();
	}

	// Run when Workspace view might be loaded; on all other pages inject "father" workspace header
	if (typeof frappe !== "undefined") {
		frappe.after_ajax(init);
		$(document).on("page-change", function () {
			var route = frappe.get_route && frappe.get_route();
			if (route && (route[0] === "Workspace" || route[0] === "Workspaces")) {
				overrideWorkspaceShowPage();
				return;
			}
			setTimeout(tryInjectContextWorkspaceHeader, 150);
		});
		// Initial load (e.g. refresh on List/Form): inject context header after a short delay
		setTimeout(function () {
			var route = frappe.get_route && frappe.get_route();
			if (route && route[0] !== "Workspace" && route[0] !== "Workspaces") tryInjectContextWorkspaceHeader();
		}, 500);
	}
})();
