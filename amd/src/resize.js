// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Javascript helper function for mod_exeweb module.
 *
 * @module      mod_exeweb/resize
 * @copyright   2023 3&Punt
 * @author      Juan Carrera <juan@treipunt.com>
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable no-console */

import Log from 'core/log';

let contentName = '';
let frameRequest = 0;
let wiredDocument = null;

const updateIframeTitle = function(iframe) {
    try {
        const rawTitle = iframe.contentDocument && iframe.contentDocument.title;
        const pageTitle = rawTitle ? rawTitle.replace(/\s*\|[^|]*$/, '').replace(/['"]/g, '').trim() : rawTitle;
        iframe.title = pageTitle ? contentName + ': ' + pageTitle : contentName;
    } catch (e) {
        // cross-origin content, keep existing title
    }
};

/**
 * Fits the iframe height to its content.
 */
const fitIframe = function() {
    frameRequest = 0;
    const iFrame = document.getElementById('exewebobject');
    if (!iFrame || !iFrame.contentDocument || !iFrame.contentDocument.body) {
        return;
    }
    const root = iFrame.contentDocument.documentElement;
    // Keep the page height while the iframe is shrunk, so the page scroll is not clamped.
    const holder = iFrame.parentElement;
    const holderMinHeight = holder.style.minHeight;
    holder.style.minHeight = holder.offsetHeight + 'px';
    const previous = iFrame.style.height;
    iFrame.style.width = '100%';
    // The shrunk content would get a vertical scrollbar and be measured narrower than it is shown.
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    // Shrink first so content sized with vh units (sticky footers) cannot feed back into the measure.
    iFrame.style.height = '0px'; // CSS min-height (350px) still applies.
    const measured = root.scrollHeight;
    // scrollHeight is never below the viewport: add the margin only to content taller than the minimum height.
    iFrame.style.height = (measured > iFrame.clientHeight ? measured + 50 : measured) + 'px';
    root.style.overflow = overflow;
    // Content sized with vh units may be taller at the final height (max-width: 80vh): grow once to fit it.
    // Every measure starts again from the shrunk iframe, so this cannot grow endlessly.
    const shown = root.scrollHeight;
    if (shown > iFrame.clientHeight) {
        iFrame.style.height = shown + 'px';
    }
    holder.style.minHeight = holderMinHeight;
    const height = iFrame.style.height;
    if (height !== previous) {
        Log.debug('iFrame height: ' + height);
    }
};

/**
 * Schedules fitIframe for the next animation frame; calls within a frame are coalesced.
 * This function is to be declared on window namespace so iframe onload event can find it.
 */
export const exewebResize = function() {
    if (!frameRequest) {
        frameRequest = window.requestAnimationFrame(fitIframe);
    }
};

/**
 * Shrinking the iframe to measure it makes the browser fire a resize event inside the content even when its
 * final size has not changed. Stop those events before the content handlers get them: a handler that changes
 * the DOM would set off a new measure, and so on endlessly.
 *
 * @param {Window} contentWindow
 */
const muteMeasureResizes = function(contentWindow) {
    let width = contentWindow.innerWidth;
    let height = contentWindow.innerHeight;
    // Capture listeners on the window run before the bubbling ones, which is how content handlers are added.
    contentWindow.addEventListener('resize', (event) => {
        // Events dispatched by the content scripts (to lay out charts or sliders again) are not stopped.
        if (event.isTrusted && contentWindow.innerWidth === width && contentWindow.innerHeight === height) {
            event.stopImmediatePropagation();
            return;
        }
        width = contentWindow.innerWidth;
        height = contentWindow.innerHeight;
    }, true);
};

/**
 * IFrame's onload handler. Used to keep iFrame's height dynamic, varying on iFrame's contents.
 *
 * @param {event} event
 */
export const exewebIframeOnload = function(event) {
    let iFrame = event.target;
    // Null if the user followed a link to another site inside the iframe.
    const contentDocument = iFrame.contentDocument;
    if (!contentDocument || !contentDocument.body) {
        iFrame.title = contentName;
        return;
    }
    // Already set up: init may find the content loaded before its load event fires.
    if (contentDocument === wiredDocument) {
        return;
    }
    wiredDocument = contentDocument;
    exewebResize();
    updateIframeTitle(iFrame);
    muteMeasureResizes(iFrame.contentWindow);
    // Set a mutation observer, so we can adapt to changes from iFrame's javascript (such
    // as tab clicks o hide/show sections).
    const config = {attributes: true, childList: true, subtree: true};
    new MutationObserver(exewebResize).observe(contentDocument.body, config);
    // Changes in size without DOM mutations: images and web fonts that finish loading, CSS transitions...
    new iFrame.contentWindow.ResizeObserver(exewebResize).observe(contentDocument.documentElement);
    // Watch for title changes caused by hash-based navigation within the same page.
    const titleEl = contentDocument.querySelector('title');
    if (titleEl) {
        new MutationObserver(() => updateIframeTitle(iFrame)).observe(titleEl, {childList: true});
    }
};

export const init = (iframeid, name) => {
    contentName = name || '';
    // Declare on window namespace so iframe onload event can find it.
    window.exewebResize = exewebResize;
    window.exewebIframeOnload = exewebIframeOnload;

    let page = document.getElementById('exewebpage');
    let iframe = document.getElementById('exewebobject');
    if (!page || !iframe) {
        // Displayed in a pop-up or a new window: there is no embedded content.
        return;
    }
    Log.debug('Setting iFframe load event listener');
    iframe.addEventListener('load', exewebIframeOnload);

    // The content may have finished loading before this module: its load event has already passed.
    const contentDocument = iframe.contentDocument;
    if (contentDocument && contentDocument.readyState === 'complete' && contentDocument.URL !== 'about:blank') {
        exewebIframeOnload({target: iframe});
    }

    // Watch for page width changes (drawers, window, fullscreen). Height changes come from the iframe itself.
    let pageWidth = -1;
    const pageObserver = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1].contentRect.width;
        if (width !== pageWidth) {
            pageWidth = width;
            exewebResize();
        }
    });
    pageObserver.observe(page);
};
