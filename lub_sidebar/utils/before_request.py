"""
Before request hook to conditionally exclude sidebar CSS/JS for ignored routes
"""
import frappe
from .ignore_list import should_ignore_route


def before_request():
	"""
	Set a flag if current route should be ignored.
	JavaScript will handle the actual disabling of sidebar functionality.
	"""
	try:
		# Check if current route should be ignored
		if should_ignore_route():
			# Set a flag that can be checked by JavaScript if needed
			# The primary disabling is handled in JavaScript
			if hasattr(frappe.local, "response"):
				frappe.local.response["lub_sidebar_disabled"] = True
	except Exception:
		# If anything fails, don't break the request
		pass
