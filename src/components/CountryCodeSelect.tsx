import { COUNTRY_CODES } from '../store';

interface Props {
  value: string;
  onChange: (code: string) => void;
  className?: string;
}

export function CountryCodeSelect({ value, onChange, className }: Props) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className={`min-w-[68px] border px-1.5 text-center [text-align-last:center] text-slate-700 outline-none appearance-none shrink-0 cursor-pointer ${className || ''}`}
    >
      {COUNTRY_CODES.map(cc => (
        <option key={cc.code} value={cc.code}>{cc.code}</option>
      ))}
    </select>
  );
}

export function getCountryInfo(code: string) {
  return COUNTRY_CODES.find(c => c.code === code) || COUNTRY_CODES[0];
}
