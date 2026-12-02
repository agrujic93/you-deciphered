(function () {
  'use strict';

  var cartRemovalPending = false;

  function escapeHtml(value) {
    if (typeof value !== 'string') {
      return '';
    }

    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderMessage(container, message, tone) {
    var className = 'zab-slot-results__message';

    if (tone === 'error') {
      className += ' zab-slot-results__message--error';
    }

    container.innerHTML = '<p class="' + className + '">' + escapeHtml(message) + '</p>';
  }

  function getBrowserTimeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (error) {
      return '';
    }
  }

  function parseUtcDateTime(value) {
    if (typeof value !== 'string' || !value) {
      return null;
    }

    var normalized = value.replace(' ', 'T') + 'Z';
    var date = new Date(normalized);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatYmdInTimeZone(date, timeZone) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime()) || !timeZone) {
      return '';
    }

    try {
      var parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(date);

      var year = '';
      var month = '';
      var day = '';

      parts.forEach(function (part) {
        if (part.type === 'year') year = part.value;
        if (part.type === 'month') month = part.value;
        if (part.type === 'day') day = part.value;
      });

      return year && month && day ? year + '-' + month + '-' + day : '';
    } catch (error) {
      return '';
    }
  }

  function getVisitorLocalDateYmd() {
    var now = new Date();

    if (Number.isNaN(now.getTime())) {
      return '';
    }

    var year = String(now.getFullYear());
    var month = String(now.getMonth() + 1).padStart(2, '0');
    var day = String(now.getDate()).padStart(2, '0');

    return year + '-' + month + '-' + day;
  }

  function getPreferredDefaultDate(dateInput) {
    var businessDate = (dateInput && dateInput.value) ? String(dateInput.value) : '';
    var visitorDate = getVisitorLocalDateYmd();

    if (!visitorDate) {
      return businessDate;
    }

    if (!businessDate) {
      return visitorDate;
    }

    return visitorDate > businessDate ? visitorDate : businessDate;
  }

  function formatSlotDisplay(slot, config) {
    var fallback = String(slot.start || '') + ' - ' + String(slot.end || '');
    var fallbackSummary = (String(slot.site_date || slot.date || '') + ' ' + fallback).trim();
    var startDate = parseUtcDateTime(slot.utc_start);
    var endDate = parseUtcDateTime(slot.utc_end);
    var browserTimeZone = getBrowserTimeZone();

    if (!startDate || !endDate || !browserTimeZone) {
      return {
        label: fallback,
        summary: fallbackSummary,
        timezoneText: (config.labels.businessTimezoneFormat || '').replace('%1$s', String(config.siteTimezone || 'UTC'))
      };
    }

    try {
      var timeFormatter = new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit'
      });
      var dateFormatter = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric'
      });
      var startTime = timeFormatter.format(startDate);
      var endTime = timeFormatter.format(endDate);
      var localDate = formatYmdInTimeZone(startDate, browserTimeZone);
      var siteDate = slot.site_date || '';
      var includeDate = localDate && siteDate && localDate !== siteDate;
      var label = includeDate ? dateFormatter.format(startDate) + ' ' + startTime + ' - ' + endTime : startTime + ' - ' + endTime;
      var summary = dateFormatter.format(startDate) + ' ' + startTime + ' - ' + endTime;
      var timezoneText = (config.labels.localTimezoneFormat || '')
        .replace('%1$s', browserTimeZone)
        .replace('%2$s', String(config.siteTimezone || 'UTC'));

      return {
        label: label,
        summary: summary,
        timezoneText: timezoneText
      };
    } catch (error) {
      return {
        label: fallback,
        summary: fallbackSummary,
        timezoneText: (config.labels.businessTimezoneFormat || '').replace('%1$s', String(config.siteTimezone || 'UTC'))
      };
    }
  }

  function updateTimezoneNotice(widget, text) {
    var timezoneNotice = widget.querySelector('.zab-booking-timezone');

    if (!timezoneNotice) {
      return;
    }

    timezoneNotice.textContent = text || '';
  }

  function renderSlots(widget, slots, labels) {
    var config = zabBookingData || {};
    var container = widget.querySelector('.zab-slot-results');

    if (!Array.isArray(slots) || slots.length === 0) {
      var selected = getSelectedSlots(widget);
      updateTimezoneNotice(widget, selected.length
        ? formatSlotDisplay(selected[0], config).timezoneText
        : (config.labels.businessTimezoneFormat || '').replace('%1$s', String(config.siteTimezone || 'UTC')));
      renderMessage(container, labels.noSlots);
      return;
    }

    var html = '<div class="zab-slot-results__grid">';

    var currentDate = getCurrentDate(widget);
    var currentServiceId = getServiceId(widget);

    slots.forEach(function (slot) {
      var display = formatSlotDisplay(slot, config);
      var slotDate = slot.site_date || currentDate;

      html += '<button type="button" class="zab-slot-button" aria-pressed="false" data-service-id="' + escapeHtml(String(currentServiceId)) + '" data-date="' + escapeHtml(slotDate || '') + '" data-start="' + escapeHtml(slot.start) + '" data-end="' + escapeHtml(slot.end) + '" data-utc-start="' + escapeHtml(slot.utc_start || '') + '" data-utc-end="' + escapeHtml(slot.utc_end || '') + '" data-site-date="' + escapeHtml(slot.site_date || slotDate || '') + '">';
      html += '<span>' + escapeHtml(display.label) + '</span>';
      html += '</button>';

      updateTimezoneNotice(widget, display.timezoneText);
    });

    html += '</div>';
    container.innerHTML = html;
  }

  function makeSelectionKey(slot) {
    return [slot.service_id || 0, slot.date || '', slot.start || '', slot.end || ''].join('|');
  }

  function getCartSelections(config) {
    var cart = config.cartSelection;
    return cart && Array.isArray(cart.selections) ? cart.selections : [];
  }

  function updateCartCount(count) {
    if (!Number.isInteger(count) || count < 0) return;
    document.querySelectorAll('.cart-trigger .cart-count').forEach(function (element) {
      element.textContent = String(count);
    });
  }

  function findCartSelection(widget, config, key) {
    return getCartSelections(config).find(function (slot) {
      var normalized = normalizeSlotForStore(widget, slot);
      return normalized && makeSelectionKey(normalized) === key;
    });
  }

  function getSelectionStore(widget) {
    if (!widget.zabSelectionStore || typeof widget.zabSelectionStore !== 'object') {
      widget.zabSelectionStore = {};
    }

    return widget.zabSelectionStore;
  }

  function getServiceId(widget) {
    var select = widget.querySelector('.zab-booking-service');
    if (!select) {
      var fallback = parseInt((zabBookingData && zabBookingData.defaultServiceId) || 0, 10);
      return Number.isNaN(fallback) ? 0 : fallback;
    }

    var parsed = parseInt(select.value, 10);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  function isMultiMode(widget, config) {
    if (!config.allowMultipleAppointments) {
      return false;
    }

    var toggle = widget.querySelector('.zab-multi-toggle');
    return !!(toggle && toggle.checked);
  }

  function getCurrentDate(widget) {
    var dateInput = widget.querySelector('.zab-booking-date');
    return dateInput && dateInput.value ? String(dateInput.value) : '';
  }

  function normalizeSlotForStore(widget, slot) {
    if (!slot || !slot.start || !slot.end) {
      return null;
    }

    var serviceId = parseInt(slot.service_id || getServiceId(widget), 10);
    if (Number.isNaN(serviceId)) {
      serviceId = 0;
    }

    var date = String(slot.date || slot.site_date || getCurrentDate(widget) || '');

    if (!date) {
      return null;
    }

    return {
      service_id: serviceId,
      date: date,
      start: String(slot.start),
      end: String(slot.end),
      utc_start: String(slot.utc_start || ''),
      utc_end: String(slot.utc_end || ''),
      site_date: String(slot.site_date || date)
    };
  }

  function seedSelectionStoreFromCart(widget, config) {
    var store = getSelectionStore(widget);

    if (Object.keys(store).length > 0) {
      return;
    }

    var cartSelection = (config && config.cartSelection) ? config.cartSelection : null;

    if (!cartSelection || typeof cartSelection !== 'object') {
      return;
    }

    var sourceSlots = [];
    if (Array.isArray(cartSelection.selections) && cartSelection.selections.length > 0) {
      sourceSlots = cartSelection.selections;
    } else if (Array.isArray(cartSelection.slots) && cartSelection.slots.length > 0) {
      sourceSlots = cartSelection.slots.map(function (slot) {
        return {
          service_id: cartSelection.serviceId || 0,
          date: cartSelection.date || '',
          start: slot.start,
          end: slot.end,
          utc_start: slot.utc_start || '',
          utc_end: slot.utc_end || '',
          site_date: slot.site_date || cartSelection.date || ''
        };
      });
    }

    sourceSlots.forEach(function (slot) {
      var normalized = normalizeSlotForStore(widget, slot);
      if (!normalized) {
        return;
      }

      store[makeSelectionKey(normalized)] = normalized;
    });
  }

  function setSlotSelected(widget, slot, selected, clearAllFirst) {
    var store = getSelectionStore(widget);
    var normalized = normalizeSlotForStore(widget, slot);

    if (!normalized) {
      return;
    }

    if (clearAllFirst) {
      widget.zabSelectionStore = {};
      store = getSelectionStore(widget);
    }

    var key = makeSelectionKey(normalized);

    if (selected) {
      store[key] = normalized;
      return;
    }

    delete store[key];
  }

  function isSlotSelected(widget, slot) {
    var normalized = normalizeSlotForStore(widget, slot);

    if (!normalized) {
      return false;
    }

    var store = getSelectionStore(widget);
    return !!store[makeSelectionKey(normalized)];
  }

  function getSelectedSlots(widget) {
    var store = getSelectionStore(widget);
    var selected = Object.keys(store).map(function (key) {
      return store[key];
    });

    selected.sort(function (a, b) {
      var dateCompare = String(a.date).localeCompare(String(b.date));
      if (dateCompare !== 0) {
        return dateCompare;
      }

      var startCompare = String(a.start).localeCompare(String(b.start));
      if (startCompare !== 0) {
        return startCompare;
      }

      return String(a.end).localeCompare(String(b.end));
    });

    return selected;
  }

  function syncActiveButtonsFromStore(widget) {
    var buttons = widget.querySelectorAll('.zab-slot-button');

    buttons.forEach(function (button) {
      var slot = {
        service_id: button.getAttribute('data-service-id') || getServiceId(widget),
        date: button.getAttribute('data-date') || '',
        start: button.getAttribute('data-start') || '',
        end: button.getAttribute('data-end') || '',
        utc_start: button.getAttribute('data-utc-start') || '',
        utc_end: button.getAttribute('data-utc-end') || '',
        site_date: button.getAttribute('data-site-date') || ''
      };

      var selected = isSlotSelected(widget, slot);
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  function pruneUnavailableSelectionsForCurrentView(widget, slots, config) {
    var serviceId = getServiceId(widget);
    var date = getCurrentDate(widget);

    if (!date) {
      return;
    }

    var available = {};

    (Array.isArray(slots) ? slots : []).forEach(function (slot) {
      if (!slot || !slot.start || !slot.end) {
        return;
      }

      var normalized = normalizeSlotForStore(widget, {
        service_id: serviceId,
        date: slot.site_date || date,
        start: slot.start,
        end: slot.end,
        utc_start: slot.utc_start || '',
        utc_end: slot.utc_end || '',
        site_date: slot.site_date || date
      });

      if (!normalized) {
        return;
      }

      available[makeSelectionKey(normalized)] = true;
    });

    var store = getSelectionStore(widget);
    Object.keys(store).forEach(function (key) {
      var slot = store[key];

      if (!slot) {
        return;
      }

      if (parseInt(slot.service_id, 10) !== serviceId || String(slot.date) !== String(date)) {
        return;
      }

      if (!available[key] && !findCartSelection(widget, config, key)) {
        delete store[key];
      }
    });
  }

  function updateSelectionSummary(widget, config) {
    var selectedStart = widget.querySelector('.zab-selected-slot-start');
    var selectedEnd = widget.querySelector('.zab-selected-slot-end');
    var selectedText = widget.querySelector('.zab-booking-action__selected');
    var appointments = widget.querySelector('.zab-booking-action__appointments');
    var slots = getSelectedSlots(widget);
    var focusedButton = appointments.contains(document.activeElement) && document.activeElement.matches('.zab-booking-action__remove')
      ? document.activeElement : null;
    var focusedKey = focusedButton ? focusedButton.dataset.selectionKey : '';
    var multiFormat = config.labels.multiSelectedGlobalFormat || config.labels.multiSelectedFormat || 'Selected %1$d appointments';

    setActionButtonState(widget, widget.dataset.zabProcessing === '1', config.labels);
    appointments.textContent = '';
    appointments.hidden = slots.length === 0;
    widget.querySelector('.zab-booking-action__hold').hidden = slots.length === 0;

    if (slots.length === 0) {
      if (selectedStart) selectedStart.value = '';
      if (selectedEnd) selectedEnd.value = '';
      selectedText.textContent = config.labels.selectionPrompt;
      return;
    }

    if (selectedStart) selectedStart.value = slots[0].start;
    if (selectedEnd) selectedEnd.value = slots[0].end;

    if (slots.length > 1) {
      selectedText.textContent = multiFormat.replace('%1$d', String(slots.length));
    } else {
      selectedText.textContent = config.labels.singleSelected;
    }

    slots.forEach(function (slot) {
      var summary = formatSlotDisplay(slot, config).summary;
      var serviceSelect = widget.querySelector('.zab-booking-service');
      var serviceOption = serviceSelect && Array.from(serviceSelect.options).find(function (option) {
        return option.value === String(slot.service_id);
      });
      var singleService = widget.querySelector('.zab-booking-service-summary');
      var cartItem = findCartSelection(widget, config, makeSelectionKey(slot));
      var service = serviceOption ? serviceOption.textContent : (cartItem && cartItem.service_name) || '';
      if (!serviceSelect && singleService && Number(config.defaultServiceId) === Number(slot.service_id)) {
        service = singleService.textContent;
      }
      if (service) {
        summary = config.labels.selectionWithService.replace(/%1\$s|%2\$s/g, function (placeholder) {
          return placeholder === '%1$s' ? service : summary;
        });
      }
      var item = document.createElement('li');
      var text = document.createElement('span');
      var button = document.createElement('button');
      text.textContent = summary;
      button.type = 'button';
      button.className = 'zab-booking-action__remove';
      button.dataset.selectionKey = makeSelectionKey(slot);
      button.textContent = config.labels.removeSelection;
      button.setAttribute('aria-label', config.labels.removeSelectionLabel.replace('%s', summary));
      button.disabled = widget.dataset.zabProcessing === '1' || cartRemovalPending;
      var row = document.createElement('div');
      row.className = 'zab-booking-action__appointment';
      row.appendChild(text);
      row.appendChild(button);
      item.appendChild(row);
      appointments.appendChild(item);
      if (focusedKey && button.dataset.selectionKey === focusedKey && !button.disabled) {
        button.focus();
      }
    });
  }

  function setActionButtonState(widget, isBusy, labels) {
    var actionButton = widget.querySelector('.zab-booking-action__button');

    if (!actionButton) {
      return;
    }

    widget.querySelectorAll('.zab-booking-action__remove').forEach(function (button) {
      button.disabled = isBusy || cartRemovalPending;
    });

    widget.querySelectorAll('.zab-slot-button').forEach(function (button) {
      button.disabled = isBusy || cartRemovalPending;
    });

    if (isBusy) {
      actionButton.disabled = true;
      actionButton.classList.add('is-busy');
      actionButton.textContent = labels.processingCheckout || labels.continueCheckout;
      return;
    }

    actionButton.disabled = cartRemovalPending || getSelectedSlots(widget).length === 0;
    actionButton.classList.remove('is-busy');
    actionButton.textContent = labels.continueCheckout;
  }

  function addSelection(widget, config, slot) {
    if (cartRemovalPending || !widget.zabSlotsReady) return;
    var widgets = Array.from(document.querySelectorAll('[data-zab-widget="1"]'));
    var feedback = widget.querySelector('.zab-booking-action__feedback');
    var clickedButton = document.activeElement;
    var slots = getCartSelections(config).concat([slot]);
    cartRemovalPending = true;
    feedback.textContent = config.labels.addingToCart;
    widgets.forEach(function (item) {
      setActionButtonState(item, false, config.labels);
    });
    var formData = new FormData();
    formData.append('action', 'zab_start_checkout');
    formData.append('nonce', config.nonce);
    formData.append('date', slots[0].date);
    formData.append('start_time', slots[0].start);
    formData.append('end_time', slots[0].end);
    formData.append('slots', JSON.stringify(slots));
    formData.append('service_id', String(slots[0].service_id || getServiceId(widget)));
    formData.append('browser_tz', getBrowserTimeZone());

    fetch(config.ajaxUrl, {
      method: 'POST',
      credentials: 'same-origin',
      body: formData
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (payload) {
        if (!payload || payload.success !== true || !payload.data || !payload.data.cartSelection) {
          feedback.textContent = (payload && payload.data && payload.data.message) ? payload.data.message : config.labels.addCartError;
          return;
        }

        config.cartSelection = payload.data.cartSelection;
        updateCartCount(payload.data.cart_count);
        cartRemovalPending = false;
        feedback.textContent = '';
        widgets.forEach(function (item) {
          item.zabSelectionStore = {};
          seedSelectionStoreFromCart(item, config);
          fetchSlots(item, config);
        });
        if (document.activeElement === document.body || document.activeElement === clickedButton) {
          widget.querySelector('.zab-booking-action__selected').focus({ preventScroll: true });
        }
        if (config.redirectToCheckout && !isMultiMode(widget, config)) {
          window.location.href = config.cartUrl;
        }
      })
      .catch(function () {
        feedback.textContent = config.labels.addCartError;
      })
      .finally(function () {
        cartRemovalPending = false;
        widgets.forEach(function (item) {
          setActionButtonState(item, false, config.labels);
        });
      });
  }

  function fetchSlots(widget, config) {
    var dateInput = widget.querySelector('.zab-booking-date');
    var resultContainer = widget.querySelector('.zab-slot-results');

    if (!dateInput || !resultContainer) {
      return;
    }

    var requestId = (widget.zabSlotsRequestId || 0) + 1;
    widget.zabSlotsRequestId = requestId;
    widget.zabSlotsReady = false;
    updateSelectionSummary(widget, config);
    resultContainer.removeAttribute('aria-busy');

    if (!dateInput.value) {
      renderMessage(resultContainer, config.labels.selectDateFirst);
      return;
    }

    renderMessage(resultContainer, config.labels.loading);
    resultContainer.setAttribute('aria-busy', 'true');

    var formData = new FormData();
    formData.append('action', 'zab_get_available_slots');
    formData.append('nonce', config.nonce);
    formData.append('date', dateInput.value);
    formData.append('service_id', String(getServiceId(widget)));

    fetch(config.ajaxUrl, {
      method: 'POST',
      credentials: 'same-origin',
      body: formData
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (payload) {
        if (requestId !== widget.zabSlotsRequestId) return;
        if (!payload || payload.success !== true || !payload.data || !Array.isArray(payload.data.slots)) {
          renderMessage(resultContainer, config.labels.error, 'error');
          return;
        }

        renderSlots(widget, payload.data.slots, config.labels);
        pruneUnavailableSelectionsForCurrentView(widget, payload.data.slots, config);
        syncActiveButtonsFromStore(widget);
        widget.zabSlotsReady = true;
        updateSelectionSummary(widget, config);
      })
      .catch(function () {
        if (requestId !== widget.zabSlotsRequestId) return;
        renderMessage(resultContainer, config.labels.error, 'error');
      })
      .finally(function () {
        if (requestId === widget.zabSlotsRequestId) {
          resultContainer.removeAttribute('aria-busy');
        }
      });
  }

  function removeSelection(widget, config, removeButton) {
    var key = removeButton.dataset.selectionKey;
    var buttons = Array.from(widget.querySelectorAll('.zab-booking-action__remove'));
    var index = buttons.indexOf(removeButton);
    var slot = getSelectionStore(widget)[key];
    if (!slot) {
      return;
    }

    function focusSummary() {
      var remaining = widget.querySelectorAll('.zab-booking-action__remove');
      var target = remaining[Math.min(index, remaining.length - 1)] || widget.querySelector('.zab-booking-action__selected');
      target.focus();
    }

    var cartSlot = findCartSelection(widget, config, key);
    if (!cartSlot) {
      setSlotSelected(widget, slot, false, false);
      syncActiveButtonsFromStore(widget);
      updateSelectionSummary(widget, config);
      focusSummary();
      return;
    }

    var widgets = Array.from(document.querySelectorAll('[data-zab-widget="1"]'));
    if (widgets.some(function (item) { return item.dataset.zabProcessing === '1'; })) {
      return;
    }

    function syncControls() {
      widgets.forEach(function (item) {
        setActionButtonState(item, item.dataset.zabProcessing === '1', config.labels);
      });
    }

    var feedback = widget.querySelector('.zab-booking-action__feedback');
    feedback.textContent = '';
    cartRemovalPending = true;
    syncControls();

    var formData = new FormData();
    formData.append('action', 'zab_remove_cart_booking');
    formData.append('nonce', config.nonce);
    formData.append('cart_key', cartSlot.cart_key);

    fetch(config.ajaxUrl, {
      method: 'POST',
      credentials: 'same-origin',
      body: formData
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (payload) {
        if (!payload || payload.success !== true || !payload.data || !payload.data.cartSelection) {
          throw new Error(config.labels.removeCartError);
        }

        config.cartSelection = payload.data.cartSelection;
        updateCartCount(payload.data.cart_count);
        cartRemovalPending = false;
        var restoreFocus = document.activeElement === document.body || document.activeElement === removeButton;
        widgets.forEach(function (item) {
          setSlotSelected(item, slot, false, false);
          fetchSlots(item, config);
        });
        if (restoreFocus) focusSummary();
      })
      .catch(function () {
        cartRemovalPending = false;
        syncControls();
        feedback.textContent = config.labels.removeCartError;
        if (document.activeElement === document.body) focusSummary();
      });
  }

  function bindSlotSelection(widget, config) {
    widget.addEventListener('click', function (event) {
      var removeButton = event.target.closest('.zab-booking-action__remove');
      if (!removeButton || removeButton.disabled) {
        return;
      }

      removeSelection(widget, config, removeButton);
    });

    widget.addEventListener('click', function (event) {
      var button = event.target.closest('.zab-slot-button');
      if (!button || cartRemovalPending || widget.dataset.zabProcessing === '1') {
        return;
      }

      var slot = {
        service_id: button.getAttribute('data-service-id') || getServiceId(widget),
        date: button.getAttribute('data-date') || getCurrentDate(widget),
        start: button.getAttribute('data-start') || '',
        end: button.getAttribute('data-end') || '',
        utc_start: button.getAttribute('data-utc-start') || '',
        utc_end: button.getAttribute('data-utc-end') || '',
        site_date: button.getAttribute('data-site-date') || button.getAttribute('data-date') || ''
      };

      if (!isSlotSelected(widget, slot)) addSelection(widget, config, slot);
    });

    widget.addEventListener('click', function (event) {
      var continueButton = event.target.closest('.zab-booking-action__button');
      if (!continueButton) {
        return;
      }

      if (getSelectedSlots(widget).length === 0) {
        window.alert(config.labels.noSlotSelected || '');
        return;
      }

      if (!cartRemovalPending) window.location.href = config.cartUrl;
    });
  }

  function initDatePicker(widget, config) {
    var dateInput = widget.querySelector('.zab-booking-date');
    if (!dateInput) {
      return;
    }

    var preferredDefaultDate = getPreferredDefaultDate(dateInput);

    if (preferredDefaultDate) {
      dateInput.value = preferredDefaultDate;
    }

    if (typeof flatpickr === 'function') {
      flatpickr(dateInput, {
        dateFormat: 'Y-m-d',
        defaultDate: preferredDefaultDate || null,
        minDate: dateInput.getAttribute('data-min-date') || 'today',
        disableMobile: true,
        static: true,
        onChange: function () {
          fetchSlots(widget, config);
        }
      });
      return;
    }

    dateInput.setAttribute('type', 'date');
    dateInput.setAttribute('min', dateInput.getAttribute('data-min-date') || '');
    dateInput.addEventListener('change', function () {
      fetchSlots(widget, config);
    });
  }

  function initWidget(widget, config) {
    var serviceSelect = widget.querySelector('.zab-booking-service');
    var continueButton = widget.querySelector('.zab-booking-action__button');
    var multiToggle = widget.querySelector('.zab-multi-toggle');
    var cartSelection = (config && config.cartSelection) ? config.cartSelection : null;

    if (cartSelection && typeof cartSelection === 'object') {
      if (serviceSelect && cartSelection.serviceId) {
        serviceSelect.value = String(cartSelection.serviceId);
      }

      var dateInput = widget.querySelector('.zab-booking-date');
      if (dateInput && cartSelection.date) {
        dateInput.value = String(cartSelection.date);
      }
    }

    seedSelectionStoreFromCart(widget, config);

    initDatePicker(widget, config);
    bindSlotSelection(widget, config);

    if (continueButton && config.labels && config.labels.continueCheckout) {
      continueButton.textContent = config.labels.continueCheckout;
    }

    widget.dataset.zabProcessing = '0';

    updateTimezoneNotice(
      widget,
      (config.labels.businessTimezoneFormat || '').replace('%1$s', String(config.siteTimezone || 'UTC'))
    );

    if (serviceSelect) {
      serviceSelect.addEventListener('change', function () {
        fetchSlots(widget, config);
      });
    }

    if (multiToggle) {
      multiToggle.addEventListener('change', function () {
        syncActiveButtonsFromStore(widget);
        updateSelectionSummary(widget, config);
      });

      if (getSelectedSlots(widget).length > 1) {
        multiToggle.checked = true;
      }
    }

    fetchSlots(widget, config);
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (typeof zabBookingData === 'undefined') {
      return;
    }

    var widgets = document.querySelectorAll('[data-zab-widget="1"]');

    widgets.forEach(function (widget) {
      initWidget(widget, zabBookingData);
    });
  });
})();
