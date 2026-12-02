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
 * Resizes iFrame and container height to iframes body size.
 * This function is to be declared on window namespace so iframe onload event can find it.
 * Used as mutation observer callback.
 *
 */
export const exewebResize = function() {
    let iFrame = document.querySelector('#exewebobject');
    if (iFrame && iFrame.contentDocument && iFrame.contentDocument.body) {
        // Remember scroll positions: shrinking the iframe can clamp them.
        const page = document.getElementById('exewebpage');
        const winY = window.scrollY;
        const pageY = page ? page.scrollTop : 0; // Scroller in fullscreen mode.
        iFrame.style.width = '100%';
        // Shrink first so content sized with vh units (sticky footers) cannot feed back into the measure.
        iFrame.style.height = '0px'; // CSS min-height (350px) still applies.
        let iFrameHeight = iFrame.contentDocument.documentElement.scrollHeight;
        iFrame.style.height = (iFrameHeight + 50) + 'px';
        window.scrollTo(window.scrollX, winY);
        if (page) {
            page.scrollTop = pageY;
        }
        Log.debug('iFrame height: ' + (iFrameHeight + 50) + 'px');
    }
};

/**
 * IFrame's onload handler. Used to keep iFrame's height dynamic, varying on iFrame's contents.
 *
 * @param {event} event
 */
export const exewebIframeOnload = function(event) {
    exewebResize();
    let iFrame = event.target;
    updateIframeTitle(iFrame);
    // Set a mutation observer, so we can adapt to changes from iFrame's javascript (such
    // as tab clicks o hide/show sections).
    const config = {attributes: true, childList: true, subtree: true};
    const observer = new MutationObserver(window.exewebResize);
    observer.observe(iFrame.contentDocument.body, config);
    // Watch for title changes caused by hash-based navigation within the same page.
    const titleEl = iFrame.contentDocument.querySelector('title');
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
    Log.debug('Setting iFframe load event listener');
    iframe.addEventListener('load', exewebIframeOnload);

    if (iframe.contentDocument.readyState === 'complete') {
        exewebResize();
        updateIframeTitle(iframe);
    }

    // Watch for page changes.
    const pageObserver = new ResizeObserver(exewebResize);
    pageObserver.observe(page);
};
