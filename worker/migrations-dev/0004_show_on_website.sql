-- The plugin-wide switch of "Forms - Popup & Inline.pdf": when it is off, no form of the store is shown on the
-- storefront, whatever each form's own availability. On by default, so forms that are live stay live.

ALTER TABLE store_settings ADD COLUMN show_on_website INTEGER NOT NULL DEFAULT 1;
