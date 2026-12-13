import { useLayoutEffect, useRef } from 'react';
import { formatCurrencyInput, parseCurrencyInput } from '../lib/currencyInput';

export default function CurrencyInput({ value, currency, onChange, ...props }) {
  const inputRef = useRef(null);
  const selection = useRef(null);
  const formatted = formatCurrencyInput(value, currency);

  useLayoutEffect(() => {
    if (selection.current !== null && document.activeElement === inputRef.current) {
      inputRef.current.setSelectionRange(selection.current, selection.current);
    }
    selection.current = null;
  }, [value, currency]);

  const change = (event) => {
    const input = event.target;
    let text = input.value;
    const position = input.selectionStart;
    if (event.nativeEvent.inputType === 'insertText' && event.nativeEvent.data === ','
      && new Intl.NumberFormat().formatToParts(1.1).some((part) => part.type === 'decimal' && part.value === ',')
      && !text.includes('.')) {
      text = `${text.slice(0, position - 1)}.${text.slice(position)}`;
    }
    const raw = parseCurrencyInput(text);
    if (raw === null) return;
    const prefix = parseCurrencyInput(text.slice(0, position));
    selection.current = formatCurrencyInput(prefix ?? '', currency).length;
    onChange(raw);
  };

  const keyDown = (event) => {
    const input = event.currentTarget;
    const position = input.selectionStart;
    if (position !== input.selectionEnd) return;
    if (event.key === 'Backspace' && input.value[position - 1] === ',') {
      input.setSelectionRange(position - 1, position - 1);
    } else if (event.key === 'Delete' && input.value[position] === ',') {
      input.setSelectionRange(position + 1, position + 1);
    }
  };

  return <input {...props} ref={inputRef} type="text" inputMode="decimal" value={formatted} onChange={change} onKeyDown={keyDown} />;
}
