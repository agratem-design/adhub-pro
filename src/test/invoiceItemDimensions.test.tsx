import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DimensionsRow, calculateItemTotalPrice } from '@/components/billing/InvoiceItemExtras';

describe('calculateItemTotalPrice', () => {
  it('returns quantity * unit_price when no dimensions are active', () => {
    expect(calculateItemTotalPrice({ quantity: 3, unit_price: 50, width: null, height: null, depth: null })).toBe(150);
  });

  it('converts cm to meters for single active dimension', () => {
    expect(calculateItemTotalPrice({ quantity: 2, unit_price: 100, width: 250, height: null, depth: null })).toBe(500);
  });

  it('converts cm to meters for two active dimensions (area)', () => {
    expect(calculateItemTotalPrice({ quantity: 2, unit_price: 50, width: 200, height: 150, depth: null })).toBe(300);
  });

  it('converts cm to meters for all three active dimensions (volume)', () => {
    expect(calculateItemTotalPrice({ quantity: 1, unit_price: 100, width: 200, height: 150, depth: 50 })).toBe(150);
  });
});

describe('DimensionsRow', () => {
  it('disables length, width, and height inputs by default until each is enabled', () => {
    const onChange = vi.fn();
    render(<DimensionsRow width={null} height={null} depth={null} onChange={onChange} />);

    const lengthInput = screen.getByPlaceholderText('الطول (سم)') as HTMLInputElement;
    const widthInput = screen.getByPlaceholderText('العرض (سم)') as HTMLInputElement;
    const heightInput = screen.getByPlaceholderText('الارتفاع (سم)') as HTMLInputElement;

    expect(lengthInput.disabled).toBe(true);
    expect(widthInput.disabled).toBe(true);
    expect(heightInput.disabled).toBe(true);

    // Enable only العرض
    fireEvent.click(screen.getByLabelText('تفعيل العرض'));
    expect(lengthInput.disabled).toBe(true);
    expect(widthInput.disabled).toBe(false);
    expect(heightInput.disabled).toBe(true);

    // Type a value in العرض
    fireEvent.change(widthInput, { target: { value: '150' } });
    expect(onChange).toHaveBeenCalledWith('height', 150);

    // Disable العرض clears the value
    fireEvent.click(screen.getByLabelText('تفعيل العرض'));
    expect(widthInput.disabled).toBe(true);
    expect(onChange).toHaveBeenCalledWith('height', null);
  });

  it('auto-enables dimensions that already have values (edit mode)', () => {
    const onChange = vi.fn();
    render(<DimensionsRow width={200} height={null} depth={50} onChange={onChange} />);

    expect((screen.getByPlaceholderText('الطول (سم)') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByPlaceholderText('العرض (سم)') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByPlaceholderText('الارتفاع (سم)') as HTMLInputElement).disabled).toBe(false);
  });

  it('switches dimension unit between cm and meters seamlessly', () => {
    const onChange = vi.fn();
    render(<DimensionsRow width={200} height={null} depth={null} onChange={onChange} />);

    // Switch to meters
    fireEvent.click(screen.getByRole('button', { name: 'متر' }));
    const lengthInMeters = screen.getByPlaceholderText('الطول (م)') as HTMLInputElement;
    expect(lengthInMeters.value).toBe('2');

    // Entering 3.5 meters stores 350 cm
    fireEvent.change(lengthInMeters, { target: { value: '3.5' } });
    expect(onChange).toHaveBeenCalledWith('width', 350);
  });
});
