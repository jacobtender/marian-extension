import { getHardcoverEditTarget, isExistingEditionEditUrl } from "../shared/hardcover.js";

const DEBUG_FIELDS = false;
const DEBUG_PUBLISHER = false;
const DEBUG_COVER = false;

function normalizeSpace(value) {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function debugField(fieldLabel, message, extra) {
  if (
    !DEBUG_FIELDS
    && !(DEBUG_PUBLISHER && fieldLabel === "Publisher")
    && !(DEBUG_COVER && fieldLabel === "Cover")
  ) return;
  if (extra === undefined) {
    console.log(`[Marian fill][${fieldLabel}] ${message}`);
    return;
  }
  console.log(`[Marian fill][${fieldLabel}] ${message}`, extra);
}

function setNativeInputValue(control, nextValue) {
  const prototype = control instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

  if (descriptor?.set) {
    descriptor.set.call(control, nextValue);
  } else {
    control.value = nextValue;
  }
}

async function fetchImageAsUploadFile(url) {
  debugField("Cover", "fetching image", { url });
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch cover image: ${response.status}`);
  }

  const blob = await response.blob();
  const type = blob.type.toLowerCase();
  debugField("Cover", "fetched image", { type, size: blob.size });

  if (type === "image/jpeg" || type === "image/jpg" || type === "image/png") {
    const extension = type.includes("png") ? "png" : "jpg";
    return new File([blob], `cover.${extension}`, { type });
  }

  if (typeof createImageBitmap !== "function") {
    throw new Error(`Unsupported cover format: ${type || "unknown"}`);
  }

  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Failed to prepare cover conversion canvas.");
  }

  context.drawImage(bitmap, 0, 0);

  const convertedBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!convertedBlob) {
    throw new Error("Failed to convert cover image.");
  }

  return new File([convertedBlob], "cover.png", { type: "image/png" });
}

async function fillCover(details, field) {
  const coverUrl = details.img;
  if (!coverUrl) return false;

  const section = findSectionByLabelText(field.sectionLabel);
  debugField("Cover", "resolved section", { found: !!section, coverUrl });
  if (!section) return false;

  const existingCoverImage = section.querySelector('img');
  if (existingCoverImage) {
    debugField("Cover", "skipping existing cover", {
      src: existingCoverImage.getAttribute("src")
    });
    return true;
  }

  const pickerButton = section.querySelector('button[aria-haspopup="listbox"]');
  debugField("Cover", "picker button", { found: !!pickerButton });
  if (pickerButton && isInteractableElement(pickerButton)) {
    triggerPointerClick(pickerButton);
    await wait(150);
  }

  const uploadOption = Array.from(document.querySelectorAll('[role="option"]')).find((option) =>
    normalizeSpace(option.textContent || "").includes("upload a new cover")
  );
  debugField("Cover", "upload option", { found: !!uploadOption });
  if (uploadOption) {
    triggerPointerClick(uploadOption);
    await wait(150);
  }

  await waitFor(() => !!document.querySelector(field.selector), 1500, 75);
  const fileInput = document.querySelector(field.selector);
  debugField("Cover", "file input", { found: !!fileInput, id: fileInput?.id || null });
  if (!fileInput) return false;

  const file = await fetchImageAsUploadFile(coverUrl);
  const transfer = new DataTransfer();
  transfer.items.add(file);
  fileInput.files = transfer.files;
  debugField("Cover", "assigned file", {
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
    fileCount: fileInput.files?.length || 0
  });
  fileInput.dispatchEvent(new Event("input", { bubbles: true }));
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  await wait(200);
  debugField("Cover", "post change", { fileCount: fileInput.files?.length || 0 });
  return true;
}

function wait(ms = 75) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function triggerPointerClick(element) {
  const eventInit = { bubbles: true, cancelable: true, view: window };
  element.dispatchEvent(new MouseEvent("pointerdown", eventInit));
  element.dispatchEvent(new MouseEvent("mousedown", eventInit));
  element.dispatchEvent(new MouseEvent("pointerup", eventInit));
  element.dispatchEvent(new MouseEvent("mouseup", eventInit));
  element.click();
}

function triggerKeyboardEvent(element, key) {
  const eventInit = { key, bubbles: true, cancelable: true };
  element.dispatchEvent(new KeyboardEvent("keydown", eventInit));
  element.dispatchEvent(new KeyboardEvent("keyup", eventInit));
}

async function typeIntoControl(control, value, delayMs = 35) {
  control.focus();
  setNativeInputValue(control, "");
  control.dispatchEvent(new InputEvent("input", {
    bubbles: true,
    inputType: "deleteContentBackward",
    data: null
  }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
  await wait(delayMs);

  let currentValue = "";
  for (const char of String(value ?? "")) {
    currentValue += char;
    control.dispatchEvent(new KeyboardEvent("keydown", { key: char, bubbles: true, cancelable: true }));
    control.dispatchEvent(new KeyboardEvent("keypress", { key: char, bubbles: true, cancelable: true }));
    control.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: char
    }));
    setNativeInputValue(control, currentValue);
    control.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: "insertText",
      data: char
    }));
    control.dispatchEvent(new KeyboardEvent("keyup", { key: char, bubbles: true, cancelable: true }));
    await wait(delayMs);
  }

  control.dispatchEvent(new Event("change", { bubbles: true }));
}

function getOptionPrimaryText(option) {
  const candidates = [
    option.querySelector('.font-semibold .ais-Highlight'),
    option.querySelector('.font-semibold'),
    option.querySelector('.ais-Highlight'),
    option.querySelector('span'),
    option
  ].filter(Boolean);

  for (const candidate of candidates) {
    const text = normalizeSpace(candidate.textContent || "");
    if (!text) continue;

    const cleaned = text
      .replace(/\b\d[\d,]*\s+editions?\b/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (cleaned) return cleaned;
  }

  return "";
}

function getOptionPrimaryDisplayText(option) {
  const candidates = [
    option.querySelector('.font-semibold .ais-Highlight'),
    option.querySelector('.font-semibold'),
    option.querySelector('.ais-Highlight'),
    option.querySelector('span'),
    option
  ].filter(Boolean);

  for (const candidate of candidates) {
    const text = (candidate.textContent || "")
      .replace(/\b\d[\d,]*\s+editions?\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    if (text) return text;
  }

  return "";
}

function formatDateForInput(value) {
  if (!value) return "";

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  const match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    const [, month, day, year] = match;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  return raw;
}

function getNormalizedControlValue(control) {
  if (control.getAttribute("type") === "date") {
    return formatDateForInput(control.value);
  }

  return String(control.value ?? "").trim();
}

function getButtonDisplayText(control) {
  const text = normalizeSpace(control.textContent || "");
  if (!text) return "";

  const placeholderPrefixes = [
    "select",
    "no cover set",
    "unset ",
    "upload a new cover",
    "click to select a file",
    "tap to select a file"
  ];

  if (placeholderPrefixes.some((prefix) => text.startsWith(prefix))) {
    return "";
  }

  return text;
}

function existingValueStatus(control, field, desired) {
  const current = control.tagName === "BUTTON"
    ? getButtonDisplayText(control)
    : getNormalizedControlValue(control);
  if (!current) return null;
  const expected = control.type === "date" ? formatDateForInput(desired) : String(desired);
  if (field.label === "Reading Format" && matchesReadingFormatOption(current, expected)) return "unchanged";
  if (field.label === "ISBN-10" || field.label === "ISBN-13") {
    const compact = isbn => normalizeSpace(isbn).replace(/[-\s]/g, "");
    if (compact(current) === compact(expected)) return "unchanged";
  }
  if (normalizeSpace(current) === normalizeSpace(expected)) return "unchanged";
  return field.overwriteExisting ? null : "conflicts";
}

function findSectionByLabelText(labelText) {
  const normalizedLabel = normalizeSpace(labelText);
  const labels = Array.from(document.querySelectorAll("label"));
  const match = labels.find((label) => normalizeSpace(label.textContent || "") === normalizedLabel);
  if (!match) return null;

  let current = match.parentElement;
  while (current) {
    if (
      current.classList?.contains("border-t")
      || current.classList?.contains("md:border")
    ) {
      return current;
    }
    current = current.parentElement;
  }

  return match.parentElement || null;
}

function findButtonByText(root, buttonText) {
  const normalizedText = normalizeSpace(buttonText);
  return Array.from(root.querySelectorAll("button")).find((button) =>
    normalizeSpace(button.textContent || "") === normalizedText
  ) || null;
}

function isBlocked(control) {
  return control && (control.disabled || control.readOnly || control.matches?.(':disabled')
    || control.closest('[aria-disabled="true"], [aria-readonly="true"], [inert]'));
}

function isInteractableElement(element) {
  if (!element) return false;
  if (isBlocked(element)) return false;
  if (element.type === "hidden") return false;

  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") {
    return false;
  }

  if (element.getAttribute("aria-hidden") === "true") return false;
  if (element.closest("[aria-hidden='true'], [inert]")) return false;

  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function waitFor(predicate, timeoutMs = 1500, intervalMs = 50) {
  return new Promise((resolve) => {
    const start = Date.now();

    function check() {
      if (predicate()) {
        resolve(true);
        return;
      }

      if (Date.now() - start >= timeoutMs) {
        resolve(false);
        return;
      }

      setTimeout(check, intervalMs);
    }

    check();
  });
}

function getControlLabelText(control) {
  const fragments = new Set();
  const directLabel = control.closest("label");
  if (directLabel) fragments.add(directLabel.textContent || "");

  const id = control.id;
  if (id) {
    document.querySelectorAll(`label[for="${CSS.escape(id)}"]`).forEach((label) => {
      fragments.add(label.textContent || "");
    });
  }

  const labelledBy = control.getAttribute("aria-labelledby");
  if (labelledBy) {
    labelledBy.split(/\s+/).forEach((labelId) => {
      const label = document.getElementById(labelId);
      if (label) fragments.add(label.textContent || "");
    });
  }

  return normalizeSpace(Array.from(fragments).join(" "));
}

function getControlSearchText(control) {
  const parts = [
    getControlLabelText(control),
    control.getAttribute("aria-label") || "",
    control.getAttribute("placeholder") || "",
    control.getAttribute("name") || "",
    control.id || ""
  ];

  return normalizeSpace(parts.join(" "));
}

function matchesControl(control, keywords, exclusions = []) {
  const searchText = getControlSearchText(control);
  if (!searchText) return false;
  return keywords.some((keyword) => searchText.includes(keyword))
    && exclusions.every((keyword) => !searchText.includes(keyword));
}

function setControlValue(control, value) {
  const nextValue = control.getAttribute("type") === "date"
    ? formatDateForInput(value)
    : String(value ?? "");
  control.focus();
  setNativeInputValue(control, nextValue);

  control.dispatchEvent(new InputEvent("beforeinput", {
    bubbles: true,
    cancelable: true,
    inputType: "insertText",
    data: nextValue
  }));
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

async function setControlValueWithRetry(control, value, attempts = 3, fieldLabel = "Control") {
  const expectedValue = control.getAttribute("type") === "date"
    ? formatDateForInput(value)
    : String(value ?? "").trim();

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    debugField(fieldLabel, `write attempt ${attempt + 1}`, {
      expectedValue,
      beforeValue: control.value,
      type: control.getAttribute("type")
    });
    setControlValue(control, value);
    if (control.getAttribute("type") === "number") {
      triggerKeyboardEvent(control, "Enter");
      await wait(20);
      triggerKeyboardEvent(control, "Tab");
      control.blur();
    } else {
      control.dispatchEvent(new Event("blur", { bubbles: true }));
    }
    await wait(60);

    debugField(fieldLabel, `after attempt ${attempt + 1}`, {
      actualValue: control.value,
      normalizedValue: getNormalizedControlValue(control)
    });

    if (getNormalizedControlValue(control) === expectedValue) {
      return true;
    }
  }

  return getNormalizedControlValue(control) === expectedValue;
}

async function setComboboxValue(control, value, field) {
  const nextValue = String(value ?? "");
  debugField(field?.label || "Combobox", "start", {
    value: nextValue,
    controlId: control.id,
    expanded: control.getAttribute("aria-expanded")
  });
  if (document.activeElement instanceof HTMLElement && document.activeElement !== control) {
    document.activeElement.blur();
    await wait(50);
  }
  triggerPointerClick(control);
  control.focus();
  triggerKeyboardEvent(control, "ArrowDown");
  await wait(100);
  await typeIntoControl(control, nextValue, 40);
  await wait(250);

  await waitFor(() => {
    const listboxId = control.getAttribute("aria-controls");
    if (listboxId && document.getElementById(listboxId)) return true;

    return Array.from(document.querySelectorAll('[role="listbox"]')).some((el) =>
      el.id?.startsWith("headlessui-combobox-options-")
      || el.getAttribute("aria-labelledby") === control.id
    );
  }, 2000, 75);

  const listboxId = control.getAttribute("aria-controls");
  const listbox = (listboxId ? document.getElementById(listboxId) : null)
    || Array.from(document.querySelectorAll('[role="listbox"]')).find((el) =>
      el.id?.startsWith("headlessui-combobox-options-")
      || el.getAttribute("aria-labelledby") === control.id
    )
    || null;

  debugField(field?.label || "Combobox", "after typing", {
    expanded: control.getAttribute("aria-expanded"),
    listboxId,
    foundListbox: !!listbox,
    currentValue: control.value
  });

  if (!listbox) return false;

  const normalizedDesired = normalizeSpace(nextValue);
  await waitFor(() => {
    const options = Array.from(listbox.querySelectorAll('[role="option"]'));
    return options.some((option) => {
      const optionText = getOptionPrimaryText(option);
      return optionText === normalizedDesired;
    });
  }, 2500, 100);

  const options = Array.from(listbox.querySelectorAll('[role="option"]'));
  const exactDisplayMatch = options.find((option) => getOptionPrimaryDisplayText(option) === nextValue.trim());
  const exactMatch = exactDisplayMatch || options.find((option) => getOptionPrimaryText(option) === normalizedDesired);
  const match = exactMatch;

  debugField(field?.label || "Combobox", "options found", {
    count: options.length,
    firstFive: options.slice(0, 5).map((option) => getOptionPrimaryText(option)),
    exactMatch: exactMatch ? getOptionPrimaryText(exactMatch) : null,
  });

  if (!match) return false;

  control.focus();
  if (field?.comboboxStrategy === "publisher-exact-click" && exactDisplayMatch) {
    triggerPointerClick(exactDisplayMatch);
    await wait(150);
  } else if (field?.comboboxStrategy === "matched-option-enter" && exactDisplayMatch) {
    triggerPointerClick(exactDisplayMatch);
    await wait(150);
  } else if (field?.comboboxStrategy === "first-option-enter") {
    triggerKeyboardEvent(control, "ArrowDown");
    await wait(30);
    debugField(field?.label || "Combobox", "after ArrowDown", {
      activeDescendant: control.getAttribute("aria-activedescendant"),
      expanded: control.getAttribute("aria-expanded")
    });
  } else if (field?.comboboxStrategy === "matched-option-enter") {
    const optionIndex = Math.max(0, options.indexOf(match));
    for (let i = 0; i <= optionIndex; i += 1) {
      triggerKeyboardEvent(control, "ArrowDown");
      await wait(30);
    }
  } else {
    const optionIndex = Math.max(0, options.indexOf(match));
    for (let i = 0; i <= optionIndex; i += 1) {
      triggerKeyboardEvent(control, "ArrowDown");
      await wait(20);
    }
  }
  triggerKeyboardEvent(control, "Enter");
  debugField(field?.label || "Combobox", "after Enter", {
    activeDescendant: control.getAttribute("aria-activedescendant"),
    expanded: control.getAttribute("aria-expanded")
  });

  if (!field?.sectionLabel) return true;

  const committed = await waitFor(() => {
    const refreshedSection = findSectionByLabelText(field.sectionLabel);
    if (!refreshedSection) return false;
    if (typeof field?.commitCheck === "function") {
      return field.commitCheck(refreshedSection, normalizedDesired);
    }
    const sectionText = normalizeSpace(refreshedSection.textContent || "");
    const hasNoInput = !refreshedSection.querySelector('input[role="combobox"]');
    const hasChangeButton = !!findButtonByText(refreshedSection, "Change");
    return hasNoInput && hasChangeButton && sectionText.includes(normalizedDesired);
  });
  debugField(field?.label || "Combobox", "commit result", { committed });

  // Clean up any lingering open combobox/focus state before the next field runs.
  if (committed) {
    triggerKeyboardEvent(control, "Escape");
    control.blur();
    await wait(75);
  }
  return committed;
}

function matchesReadingFormatOption(optionText, desiredValue) {
  const option = normalizeSpace(optionText);
  const desired = normalizeSpace(desiredValue);

  if (option && (option === desired || option.includes(desired))) {
    return true;
  }

  if (desired === "ebook") {
    return ["ebook", "e-book", "digital", "digital book", "kindle"].some((term) => option.includes(term));
  }

  if (desired === "audiobook") {
    return ["audio", "audiobook", "audible"].some((term) => option.includes(term));
  }

  if (desired === "physical book") {
    return ["physical", "print", "paperback", "hardcover"].some((term) => option.includes(term));
  }

  return false;
}

async function setListboxValue(control, desiredValue) {
  if (control.getAttribute("aria-expanded") !== "true") triggerPointerClick(control);
  const findOption = () => {
    const list = document.getElementById(control.getAttribute("aria-controls"));
    const options = Array.from(list?.querySelectorAll('[role="option"]') ?? []);
    return options.find(option => normalizeSpace(option.textContent) === normalizeSpace(desiredValue))
      || options.find(option => matchesReadingFormatOption(option.textContent, desiredValue));
  };
  if (!await waitFor(findOption)) {
    triggerKeyboardEvent(document.activeElement || control, "Escape");
    return false;
  }
  triggerPointerClick(findOption());
  return waitFor(() => matchesReadingFormatOption(getButtonDisplayText(control), desiredValue));
}

async function setSearchableListboxValue(control, desiredValue) {
  const desired = normalizeSpace(desiredValue);
  const popup = () => document.getElementById(control.getAttribute("aria-controls"))
    || Array.from(document.querySelectorAll('[role="listbox"]')).find(el =>
      control.id && el.getAttribute("aria-labelledby") === control.id);
  const ready = () => popup()?.querySelector('[role="option"], input');
  if (!ready() && control.getAttribute("aria-expanded") !== "true") control.click();
  await waitFor(ready);
  const panel = popup();
  if (!panel) return false;

  const findMatch = () => [...panel.querySelectorAll('[role="option"]')].find(option =>
    normalizeSpace(option.textContent) === desired || getOptionPrimaryText(option) === desired);
  const search = panel.querySelector('input[type="text"], input[role="combobox"]');
  if (!findMatch() && search) {
    setControlValue(search, desiredValue);
    await waitFor(findMatch);
  }
  const match = findMatch();
  if (!match) {
    triggerKeyboardEvent(search || panel, "Escape");
    return false;
  }
  match.click();
  return waitFor(() => getButtonDisplayText(control).includes(desired));
}

function setSelectValue(control, desiredValue) {
  const normalizedDesired = normalizeSpace(desiredValue);
  const matchingOption = Array.from(control.options).find((option) => {
    const optionValue = normalizeSpace(option.value);
    const optionText = normalizeSpace(option.textContent || "");
    return optionValue === normalizedDesired || optionText === normalizedDesired;
  });

  if (!matchingOption) return false;

  control.value = matchingOption.value;
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

async function setButtonListboxValue(control, desiredValue) {
  const normalizedDesired = normalizeSpace(desiredValue);
  triggerPointerClick(control);
  await wait(100);

  const listboxId = control.getAttribute("aria-controls");
  const listbox = (listboxId ? document.getElementById(listboxId) : null)
    || Array.from(document.querySelectorAll('[role="listbox"]')).find((el) => el.getAttribute("aria-labelledby") === control.id)
    || null;
  if (!listbox) return false;

  const options = Array.from(listbox.querySelectorAll('[role="option"]'));
  const match = options.find((option) => normalizeSpace(option.textContent || "") === normalizedDesired);
  if (!match) return false;

  triggerPointerClick(match);
  await wait(100);
  return true;
}

async function findAvailableControl(field, usedControls) {
  if (field.sectionLabel && field.selector) {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
      await wait(25);
    }

    let section = findSectionByLabelText(field.sectionLabel);
    let control = section?.querySelector(field.selector) || null;
    if (field.activateButtonText && section) {
      if (field.forceActivateFirst) {
        const button = findButtonByText(section, field.activateButtonText);
        if (button && isInteractableElement(button)) {
          button.click();
          await wait(150);
          section = findSectionByLabelText(field.sectionLabel);
          control = section?.querySelector(field.selector) || null;
        }
      }

      const needsActivation = !control || !isInteractableElement(control);
      if (needsActivation) {
        const button = findButtonByText(section, field.activateButtonText);
        if (button && isInteractableElement(button)) {
          button.click();
          await wait(150);
          section = findSectionByLabelText(field.sectionLabel);
          control = section?.querySelector(field.selector) || document.querySelector(field.selector);
        }
      }
    }
    if (!control || !isInteractableElement(control)) {
      await waitFor(() => {
        const refreshedSection = findSectionByLabelText(field.sectionLabel);
        const refreshedControl = refreshedSection?.querySelector(field.selector);
        return isInteractableElement(refreshedControl);
      }, 1500, 75);
      section = findSectionByLabelText(field.sectionLabel);
      control = section?.querySelector(field.selector) || null;
    }
    if (!control && section && field.activateButtonText) {
      const button = findButtonByText(section, field.activateButtonText);
      if (button && isInteractableElement(button)) {
        button.click();
        await wait();
        section = findSectionByLabelText(field.sectionLabel);
        control = section?.querySelector(field.selector) || document.querySelector(field.selector);
      }
    }
    if (!control || usedControls.has(control) || !isInteractableElement(control)) {
      return null;
    }
    return control;
  }

  if (field.selector) {
    const control = document.querySelector(field.selector);
    if (!control || usedControls.has(control) || !isInteractableElement(control)) {
      return null;
    }
    return control;
  }

  const controls = Array.from(document.querySelectorAll("input, textarea, select"))
    .filter((control) => isInteractableElement(control));

  return controls.find((control) => {
    if (usedControls.has(control)) return false;

    if (field.elementTypes && !field.elementTypes.includes(control.tagName.toLowerCase())) {
      return false;
    }

    if (field.inputTypes && control.tagName.toLowerCase() === "input") {
      const type = (control.getAttribute("type") || "text").toLowerCase();
      if (!field.inputTypes.includes(type)) return false;
    }

    return matchesControl(control, field.keywords, field.exclusions);
  }) || null;
}

async function fillField(field, details, report, usedControls) {
  if (field.label === "Cover") {
    if (!details.img) return;
    if (findSectionByLabelText(field.sectionLabel)?.querySelector("img")) {
      report.unchanged.push(field.label);
      return;
    }
  }
  if (field.label === "Contributors") {
    const people = getContributors(details);
    if (!people.length) return;
    const section = findSectionByLabelText(field.sectionLabel);
    if (section && people.every(person => sectionHasContributor(section, person))) {
      report.unchanged.push(field.label);
      return;
    }
  }
  if (field.label === "Series") {
    if (details.Series) await fillBookSeries(details, field, report);
    return;
  }
  if (typeof field.customHandler === "function") {
    const success = await field.customHandler(details, field, usedControls);
    if (success) {
      report.filled.push(field.label);
    } else {
      report.missing.push(field.label);
    }
    return;
  }

  let value = typeof field.value === "function" ? field.value(details) : details[field.value];
  if (value == null || value === "") return;

  if (field.label === "Publisher") {
    const section = findSectionByLabelText(field.sectionLabel);
    if (section && findButtonByText(section, "Change")) {
      const matches = section.innerText.split("\n").some(line => normalizeSpace(line) === normalizeSpace(value));
      report[matches ? "unchanged" : "conflicts"].push(field.label);
      return;
    }
  }

  const container = field.sectionLabel ? findSectionByLabelText(field.sectionLabel) : document;
  const candidate = container?.querySelector(field.selector);
  if (isBlocked(candidate)) {
    const status = existingValueStatus(candidate, field, value);
    report[status || "blocked"].push(field.label);
    return;
  }
  // Hardcover only mounts page count or duration for compatible reading formats.
  if (!candidate && (field.label === "Listening Length Seconds" || field.label === "Pages")) {
    const format = findSectionByLabelText("Reading Format")?.querySelector('button[aria-haspopup="listbox"]');
    const selected = format && getButtonDisplayText(format);
    if (selected && matchesReadingFormatOption(selected, "audiobook") !== (field.label === "Listening Length Seconds")) {
      if (field.label === "Listening Length Seconds") report.formatBlocksDuration = true;
      report.blocked.push(field.label);
      return;
    }
  }

  const control = await findAvailableControl(field, usedControls);
  if (!control) {
    report.missing.push(field.label);
    return;
  }
  usedControls.add(control);
  const status = existingValueStatus(control, field, value);
  // Some existing audiobooks are classified as physical, hiding the duration input.
  const correctAudio = field.label === "Reading Format"
    && isExistingEditionEditUrl(window.location.href)
    && normalizeSpace(value) === "audiobook"
    && getButtonDisplayText(control) === "physical book"
    && normalizeSpace(document.querySelector("#field-edition-format")?.value) === "audiobook";
  if (status && !correctAudio) {
    report[status].push(field.label);
    return;
  }

  let success;
  if (control.tagName === "SELECT") {
    success = setSelectValue(control, value);
  } else if (field.widget === "listbox") {
    success = await setListboxValue(control, value);
  } else if (field.widget === "searchableListbox") {
    success = await setSearchableListboxValue(control, value);
  } else if (control.getAttribute("role") === "combobox") {
    success = await setComboboxValue(control, value, field);
  } else {
    success = await setControlValueWithRetry(control, value, 3, field.label);
  }
  report[success ? "filled" : "missing"].push(field.label);
}

function getContributors(details) {
  return (details.Contributors || [])
    .filter((contributor) => contributor?.name)
    .flatMap((contributor) => {
      const roles = Array.isArray(contributor.roles) && contributor.roles.length > 0
        ? contributor.roles
        : ["Author"];

      return roles.map((role) => ({
        name: contributor.name,
        role: role || "Author"
      }));
    });
}

// With multiple roles the Remove buttons identify individual credits.
// The reorder handle still identifies the contributor.
function contributorRow(section, name) {
  const desired = normalizeSpace(name);
  return [...section.querySelectorAll("li")].find(row => {
    const handle = row.querySelector('button[aria-label^="Reorder "]');
    if (handle) {
      const label = normalizeSpace(handle.getAttribute("aria-label"));
      return label.replace(/, currently [0-9]+$/, "") === "reorder " + desired;
    }
    const remove = row.querySelector('button[aria-label^="Remove "]');
    return normalizeSpace(remove?.getAttribute("aria-label")) === "remove " + desired;
  });
}

function sectionHasContributor(section, contributor) {
  const desiredName = normalizeSpace(contributor.name);
  const desiredRole = normalizeSpace(contributor.role || "Author");
  const row = contributorRow(section, contributor.name);
  if (row) {
    const roles = row.querySelectorAll('button[aria-label^="Contributor role:"]');
    return [...roles].some(button => normalizeSpace(button.getAttribute("aria-label"))
      .split(". click")[0] === "contributor role: " + desiredRole);
  }

  const rows = Array.from(section.querySelectorAll(".flex.flex-row.gap-4.mt-4"));

  return rows.some((row) => {
    const name = normalizeSpace(
      row.querySelector("span.text-gray-800, span.text-gray-800.dark\\:text-gray-200.text-md")?.textContent
      || row.querySelector("span")?.textContent
      || ""
    );
    const role = normalizeSpace(
      row.querySelector('button[aria-haspopup="listbox"] span')?.textContent
      || row.querySelector('button[aria-haspopup="listbox"]')?.textContent
      || ""
    );

    return name === desiredName && role === desiredRole;
  });
}

async function fillContributors(details, field) {
  const section = () => findSectionByLabelText(field.sectionLabel);
  const contributors = getContributors(details);
  for (const person of contributors) {
    if (!section()) return false;
    if (sectionHasContributor(section(), person)) continue;

    const row = () => contributorRow(section(), person.name);
    const existing = row();
    if (!existing) {
      const previous = section().querySelector(field.selector);
      const control = await findAvailableControl(field, new Set());
      if (!control || (previous && control.value.trim())) continue;
      const added = await setComboboxValue(control, person.name, {
        ...field,
        commitCheck: refreshed => !!contributorRow(refreshed, person.name)
          || sectionHasContributor(refreshed, person)
      });
      if (!added && !previous && control.isConnected) {
        triggerKeyboardEvent(control, "Escape");
        findButtonByText(section(), "Cancel")?.click();
      }
      if (!added || sectionHasContributor(section(), person)) continue;
    }

    const emptyRole = () => row()?.querySelector('button[aria-label="Choose a role"]');
    if (existing && !emptyRole()) {
      const addRole = findButtonByText(existing, "Add role");
      if (!addRole || isBlocked(addRole)) continue;
      addRole.click();
      await waitFor(emptyRole);
      // New role slots may open their picker automatically after mounting.
      await waitFor(() => emptyRole()?.getAttribute("aria-expanded") === "true", 250);
    }

    // Never replace a role that was on the form before this fill.
    const button = emptyRole() || (!existing && row()?.querySelector('button[aria-label^="Contributor role:"]'));
    if (!button) continue;
    if (button.getAttribute("aria-haspopup") === "dialog") {
      await setSearchableListboxValue(button, person.role);
      // A re-render can replace the new slot before its dialog opens.
      const pending = emptyRole();
      if (pending && pending.getAttribute("aria-expanded") !== "true" && !sectionHasContributor(section(), person)) {
        await setSearchableListboxValue(pending, person.role);
      }
    } else {
      await setButtonListboxValue(button, person.role);
    }
    const committed = await waitFor(() => sectionHasContributor(section(), person));
    if (!committed && button.getAttribute("aria-expanded") === "true") {
      const dialog = document.getElementById(button.getAttribute("aria-controls"));
      triggerKeyboardEvent(dialog?.querySelector("input") || button, "Escape");
    }
  }
  return contributors.every(person => sectionHasContributor(section(), person));
}

async function findOrAddSeries(details, field) {
  const desiredSeries = String(details.Series || "").trim();
  if (!desiredSeries) return null;

  let section = findSectionByLabelText(field.sectionLabel);
  if (!section) return false;

  const findMatchingRow = () => Array.from(section.querySelectorAll(".py-2")).find((row) => {
    const name = normalizeSpace(
      row.querySelector("span.text-gray-800, span.text-gray-800.dark\\:text-gray-200.text-md")?.textContent
      || row.querySelector("span")?.textContent
      || ""
    );
    return desiredSeries && name === normalizeSpace(desiredSeries);
  }) || null;

  let matchingRow = findMatchingRow();

  if (matchingRow) return { row: matchingRow, added: false };
  const addButton = findButtonByText(section, field.activateButtonText);
  if (addButton) {
    addButton.click();
    await wait(150);
  }

  await waitFor(() => {
    section = findSectionByLabelText(field.sectionLabel);
    return !!section?.querySelector(field.selector);
  }, 1500, 75);

  section = findSectionByLabelText(field.sectionLabel);
  const control = section?.querySelector(field.selector) || document.querySelector(field.selector);
  if (!control) return false;

  const added = await setComboboxValue(control, desiredSeries, {
    ...field,
    label: "Series",
    comboboxStrategy: "matched-option-enter",
    commitCheck: (refreshedSection, desired) => normalizeSpace(refreshedSection.textContent || "").includes(desired)
  });
  if (!added) return false;

  await waitFor(() => {
    section = findSectionByLabelText(field.sectionLabel);
    return !!findMatchingRow();
  }, 1500, 75);

  section = findSectionByLabelText(field.sectionLabel);
  matchingRow = findMatchingRow();
  return matchingRow ? { row: matchingRow, added: true } : null;
}

async function fillBookSeries(details, field, report) {
  const match = await findOrAddSeries(details, field);
  if (!match) {
    report.missing.push("Series");
    return;
  }
  report[match.added ? "filled" : "unchanged"].push("Series");

  const place = String(details["Series Place"] ?? "").trim();
  if (!place) return;
  const controls = [
    match.row.querySelector('input[id^="series-details-"]'),
    /^\d+$/.test(place) && match.row.querySelector('input[id^="series-position-"]')
  ].filter(Boolean);
  if (!controls.length) {
    report.missing.push("Series Place");
    return;
  }

  let changed = false;
  for (const input of controls) {
    if (input.value.trim() === place) continue;
    if (!await setControlValueWithRetry(input, place, 3, "Series Place")) {
      report.missing.push("Series Place");
      return;
    }
    changed = true;
  }
  report[changed ? "filled" : "unchanged"].push("Series Place");
}

async function chooseMappingOption(button, matches) {
  if (button.getAttribute("aria-expanded") !== "true") {
    if (button.getAttribute("role") === "combobox") triggerKeyboardEvent(button, "ArrowDown");
    else button.click();
  }
  const option = () => {
    const menu = document.getElementById(button.getAttribute("aria-controls"));
    return Array.from(menu?.querySelectorAll('[role="option"]') ?? [])
      .find(el => matches(el.textContent.trim()));
  };
  if (!await waitFor(option)) {
    triggerKeyboardEvent(document.activeElement || button, "Escape");
    return false;
  }
  option().click();
  return true;
}

// Hardcover has a separate Create action for mappings. Leave it to the librarian.
async function prepareAudibleMapping(ids, report) {
  const values = [...new Set([ids].flat().filter(Boolean))];
  if (!values.length) return;
  const field = "Audible mapping";
  const match = /^([A-Z0-9]{10}):([a-z]{2})$/i.exec(values[0]);
  if (!match || values.length !== 1) return report.blocked.push(field);
  const asin = match[1].toUpperCase();
  const region = "(" + match[2].toUpperCase() + ")";
  const section = findSectionByLabelText("External Mappings");
  if (!section) return report.missing.push(field);

  const existing = section.innerText.split("\n").filter(line => /^audible\s*:/i.test(line.trim()));
  if (existing.length) {
    const same = existing.some(line => line.replace(/^\s*audible\s*:\s*/i, "").trim().toUpperCase() === values[0].toUpperCase());
    return report[same ? "unchanged" : "conflicts"].push(field);
  }

  const platform = () => section.querySelector('button[aria-haspopup="listbox"]');
  const input = () => section.querySelector('input[type="text"]');
  const market = () => section.querySelector('button[role="combobox"]');
  const add = findButtonByText(section, "Add mapping");
  if (add) {
    if (isBlocked(add)) return report.blocked.push(field);
    add.click();
    await waitFor(platform);
  }
  const picker = platform();
  if (!picker) return report.missing.push(field);
  if (isBlocked(picker) || isBlocked(input())) return report.blocked.push(field);
  const selected = normalizeSpace(picker.textContent);
  if (selected === "platform" && !input()?.value.trim()) {
    const found = await chooseMappingOption(picker, label => normalizeSpace(label) === "audible");
    if (!found) return report.missing.push(field);
    await waitFor(market);
  } else if (selected !== "audible") {
    return report.conflicts.push(field);
  }

  const button = market();
  if (!button || !input()) return report.missing.push(field);
  const correctRegion = () => market()?.textContent.trim().endsWith(region);
  if (input().value.trim()) {
    const same = input().value.trim().toUpperCase() === asin && correctRegion();
    if (same) report.mappingPrepared = true;
    return report[same ? "unchanged" : "conflicts"].push(field);
  }
  if (!add && !correctRegion() && selected === "audible") return report.conflicts.push(field);
  if (isBlocked(input()) || isBlocked(button)) return report.blocked.push(field);
  if (!correctRegion()) {
    const found = await chooseMappingOption(button, label => label.endsWith(region));
    if (!found) return report.blocked.push(field);
    if (!await waitFor(correctRegion)) return report.missing.push(field);
  }

  setControlValue(input(), asin);
  if (!await waitFor(() => input()?.value === asin && correctRegion() && findButtonByText(section, "Create"))) {
    return report.missing.push(field);
  }
  report.mappingPrepared = true;
  report.filled.push(field);
}

function getBookFields() {
  return [
    { label: "Title", value: "Title", selector: "#field-title", keywords: ["title"], overwriteExisting: true },
    { label: "Headline", value: "Headline", selector: "#field-headline", keywords: ["headline"], overwriteExisting: true },
    { label: "Description", value: "Description", selector: "textarea", keywords: ["description", "blurb"], elementTypes: ["textarea"], overwriteExisting: true },
    {
      label: "Series",
      value: "Series",
      sectionLabel: "Series",
      selector: 'input[role="combobox"]',
      activateButtonText: "Add another series",
      keywords: ["series"],
      overwriteExisting: true
    },
  ];
}

function getEditionFields() {
  return [
    { label: "Title", value: "Title", selector: "#field-title", keywords: ["title"] },
    { label: "ISBN-10", value: "ISBN-10", selector: "#field-isbn-10", keywords: ["isbn 10", "isbn-10"] },
    { label: "ISBN-13", value: "ISBN-13", selector: "#field-isbn-13", keywords: ["isbn 13", "isbn-13", "ean", "isbn"] },
    { label: "ASIN", value: "ASIN", selector: "#field-asin", keywords: ["asin"] },
    {
      label: "Publisher",
      value: "Publisher",
      sectionLabel: "Publisher",
      activateButtonText: "Set Publisher",
      forceActivateFirst: true,
      selector: 'input[role="combobox"][placeholder="Search for a publisher..."]',
      comboboxStrategy: "publisher-exact-click",
      commitCheck: (section, desired) => {
        const sectionText = normalizeSpace(section.textContent || "");
        const hasNoInput = !section.querySelector('input[role="combobox"]');
        const hasChangeButton = !!findButtonByText(section, "Change");
        return hasNoInput && hasChangeButton && sectionText.includes(desired);
      },
      keywords: ["publisher", "imprint"]
    },
    {
      label: "Cover",
      sectionLabel: "Cover",
      selector: '#file-upload',
      customHandler: fillCover,
      keywords: ["cover", "image"]
    },
    {
      label: "Contributors",
      sectionLabel: "Authors & Contributions",
      activateButtonText: "Add contributor",
      selector: 'input[role="combobox"][placeholder="Search for an author..."]',
      comboboxStrategy: "matched-option-enter",
      customHandler: fillContributors,
      keywords: ["author", "authors", "writer"]
    },
    { label: "Reading Format", value: "Reading Format", sectionLabel: "Reading Format", selector: 'button[aria-haspopup="listbox"]', widget: "listbox", keywords: ["reading format"] },
    {
      label: "Pages",
      value: "Pages",
      sectionLabel: "Page Count",
      selector: 'input[type="number"]',
      keywords: ["pages", "page count"],
      inputTypes: ["text", "number"]
    },
    {
      label: "Listening Length Seconds",
      value: "Listening Length Seconds",
      sectionLabel: "Audiobook Duration",
      selector: '#field-audio-length-total-seconds',
      keywords: ["listening length", "duration", "seconds"],
      inputTypes: ["text", "number"]
    },
    { label: "Publication date", value: "Publication date", sectionLabel: "Release Date", selector: "input[type=\"date\"]", keywords: ["publication date", "published", "release date"], inputTypes: ["text", "date"] },
    { label: "Edition Format", value: "Edition Format", selector: "#field-edition-format", keywords: ["edition format", "format", "binding"] },
    { label: "Edition Information", value: "Edition Information", selector: "#field-edition-information", keywords: ["edition information", "edition note", "edition details"] },
    {
      label: "Language",
      value: "Language",
      sectionLabel: "Primary Language",
      selector: 'button[aria-haspopup="dialog"], button[aria-haspopup="listbox"]',
      widget: "searchableListbox",
      keywords: ["language"]
    },
    {
      label: "Country",
      value: "Country",
      sectionLabel: "Country",
      selector: 'button[aria-haspopup="dialog"], button[aria-haspopup="listbox"]',
      widget: "searchableListbox",
      keywords: ["country"]
    }
  ];
}

/**
 * @param {Record<string, any>} details
 * @returns {Promise<{target: string, filled: string[], unchanged: string[], conflicts: string[], blocked: string[], missing: string[], isbnInUse?: boolean, mappingPrepared?: boolean}>}
 */
export async function fillHardcoverForm(details) {
  const target = getHardcoverEditTarget(window.location.href);
  if (!target) {
    throw new Error("This is not a supported Hardcover edit page.");
  }

  const report = { target, filled: [], unchanged: [], conflicts: [], blocked: [], missing: [] };
  const fields = target === "book" ? getBookFields() : getEditionFields();
  const usedControls = new Set();

  for (const field of fields) {
    try {
      await fillField(field, details, report, usedControls);
    } catch (error) {
      console.warn("Marian could not fill", field.label, error);
      report.missing.push(field.label);
    }
  }

  if (isExistingEditionEditUrl(window.location.href) && details.Mappings?.Audible) {
    try {
      await prepareAudibleMapping(details.Mappings.Audible, report);
    } catch (error) {
      console.warn("Marian could not prepare Audible mapping", error);
      report.missing.push("Audible mapping");
    }
  }

  if (!report.filled.length && !report.unchanged.length && !report.conflicts.length && !report.blocked.length && !report.missing.length) {
    throw new Error(`No matching ${target} form fields were found on this page.`);
  }

  if (target === "edition") {
    const isbnSection = findSectionByLabelText("This edition has no ISBN");
    report.isbnInUse = /this isbn is in use/i.test(isbnSection?.innerText || "");
  }
  return report;
}
