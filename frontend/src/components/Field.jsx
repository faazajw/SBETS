export default function Field({ label, error, inline = false, children }) {
  return (
    <label className={inline ? 'field inline' : 'field'}>
      <span>{label}</span>
      {children}
      {error && <span className='error' role='alert'>{error}</span>}
    </label>
  );
}