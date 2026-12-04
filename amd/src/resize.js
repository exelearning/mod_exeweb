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

// How long, after a measure that did not change the height, mutations are taken as caused by the measure.
const QUIET_MS = 200;

let contentName = '';
let frameRequest = 0;
let quietUntil = 0;
let trailTimer = 0;
let trailing = false;
let skipTrail = false;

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
 * Remembers the scroll position of every scrolled ancestor of the iframe: the root element (window),
 * #exewebpage in fullscreen mode, #page.drawers in Moodle 4.x... Shrinking the iframe can clamp them.
 *
 * @param {HTMLElement} element
 * @returns {Array}
 */
const saveScroll = function(element) {
    const saved = [];
    for (let node = element.parentElement; node; node = node.parentElement) {
        if (node.scrollTop > 0) {
            saved.push([node, node.scrollTop]);
        }
    }
    return saved;
};

/**
 * Puts back the positions that changed. 'instant' overrides Bootstrap 5's smooth scroll-behavior on :root,
 * and nothing is scrolled when nothing moved, so touch momentum scrolling is not interrupted.
 *
 * @param {Array} saved
 */
const restoreScroll = function(saved) {
    saved.forEach(([node, top]) => {
        if (node.scrollTop !== top) {
            node.scrollTo({left: node.scrollLeft, top: top, behavior: 'instant'});
        }
    });
};

/**
 * Fits the iframe height to its content.
 */
const fitIframe = function() {
    const isTrail = trailing;
    frameRequest = 0;
    trailing = false;
    const iFrame = document.getElementById('exewebobject');
    if (!iFrame || !iFrame.contentDocument || !iFrame.contentDocument.body) {
        return;
    }
    const saved = saveScroll(iFrame);
    const previous = iFrame.style.height;
    iFrame.style.width = '100%';
    // Shrink first so content sized with vh units (sticky footers) cannot feed back into the measure.
    iFrame.style.height = '0px'; // CSS min-height (350px) still applies.
    const height = (iFrame.contentDocument.documentElement.scrollHeight + 50) + 'px';
    iFrame.style.height = height;
    restoreScroll(saved);
    if (height !== previous) {
        Log.debug('iFrame height: ' + height);
        quietUntil = 0;
        return;
    }
    // Shrinking to measure fires resize events inside the content, and their handlers may change the DOM:
    // take the mutations that follow as caused by the measure, or they would set off a new one each frame.
    quietUntil = performance.now() + QUIET_MS;
    if (isTrail) {
        skipTrail = true;
    }
};

/**
 * Resizes iFrame and container height to iframes body size.
 * This function is to be declared on window namespace so iframe onload event can find it.
 * All the calls of a frame are grouped into a single measure.
 */
export const exewebResize = function() {
    if (!frameRequest) {
        frameRequest = window.requestAnimationFrame(fitIframe);
    }
};

/**
 * Mutation observer callback.
 */
const onContentMutation = function() {
    const now = performance.now();
    if (now >= quietUntil) {
        skipTrail = false;
        exewebResize();
        return;
    }
    // Maybe caused by the last measure: measure once more when quiet, so a real change made meanwhile (the end
    // of an animation) is not missed. If that measure changes nothing either, the next ones are not repeated.
    if (!trailTimer && !skipTrail) {
        trailTimer = window.setTimeout(() => {
            trailTimer = 0;
            trailing = true;
            exewebResize();
        }, quietUntil - now);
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
    const observer = new MutationObserver(onContentMutation);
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
