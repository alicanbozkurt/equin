/**
 * The class the composed page's `<html>` carries while its global stylesheet
 * is still loading (web-artifacts' compose writes it and its reveal script
 * drops it). While it is set the body's children are `display: none` and no
 * stylesheet rule applies: computed styles and layout read then are not the
 * page's.
 */
export const STYLESHEET_PENDING_CLASS = "global-stylesheet-pending";
