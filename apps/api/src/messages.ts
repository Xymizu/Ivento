type AcceptLanguage = string | string[] | undefined;

const en: Record<string, string> = {
  'Endpoint tidak ditemukan': 'Endpoint not found',
  'Token tidak ada': 'Missing token',
  'Token tidak valid atau kedaluwarsa': 'Invalid or expired token',
  'Role tidak diizinkan': 'Role not allowed',
  'JSON tidak valid': 'Invalid JSON',
  'Terjadi kesalahan server': 'Server error',
  'Order tidak ditemukan': 'Order not found',
  'Order tidak sedang needs_review': 'Order is not in needs_review',
  'Stok tidak cukup untuk menerbitkan tiket': 'Not enough stock to issue tickets',
  'Kuota atau masa berlaku promo sudah tidak tersedia':
    'Promo quota or validity is no longer available',
  'Kategori tidak ditemukan': 'Category not found',
  'Tiket tidak dijual pada tahap penjualan saat ini':
    'Tickets are not on sale in the current sale window',
  'Tiket habis': 'Tickets sold out',
  'Kode promo tidak valid': 'Invalid promo code',
  'Kode promo tidak valid atau sudah kedaluwarsa': 'Promo code is invalid or expired',
  'Kuota kode promo sudah habis': 'Promo code quota is exhausted',
  'Gagal membuat URL pembayaran': 'Failed to create payment URL',
  'Pesanan tidak ditemukan': 'Order not found',
  'Email atau password salah': 'Incorrect email or password',
  'Akun menunggu persetujuan admin': 'Account is awaiting admin approval',
  'Pendaftaran akun ditolak admin': 'Account registration was rejected by admin',
  'Email sudah terdaftar': 'Email is already registered',
  'Tautan masuk tidak valid atau kedaluwarsa': 'Sign-in link is invalid or expired',
  'Akun tidak ditemukan': 'Account not found',
  'Kalau email valid, tautan masuk sudah dikirim.':
    'If the email is valid, a sign-in link has been sent.',
  'Kamu tidak ditugaskan ke event ini': 'You are not assigned to this event',
  'Hanya petugas approved yang bisa ditugaskan': 'Only approved staff can be assigned',
  'Event tidak ditemukan': 'Event not found',
  'Event yang sedang direview atau sudah disetujui tidak bisa diedit promotor':
    'Events under review or already approved cannot be edited by the promoter',
  'Event ini tidak bisa diajukan untuk publish': 'This event cannot be submitted for publishing',
  'File poster harus PNG, JPEG, atau WebP': 'Poster file must be PNG, JPEG, or WebP',
  'Gagal menyimpan poster ke penyimpanan': 'Failed to store poster',
  'Isi file bukan gambar PNG, JPEG, atau WebP yang valid':
    'File content is not a valid PNG, JPEG, or WebP image',
  'Waktu mulai harus sebelum waktu selesai': 'Start time must be before end time',
  'Jadwal penjualan tumpang tindih dengan jadwal lain':
    'Sale window overlaps another window',
  'Jadwal penjualan tidak ditemukan': 'Sale window not found',
  'Diskon persen harus 1 sampai 100': 'Percentage discount must be between 1 and 100',
  'Waktu mulai promo harus sebelum waktu selesai': 'Promo start time must be before end time',
  'Kode promo sudah dipakai': 'Promo code is already in use',
  'Promo tidak ditemukan': 'Promo not found',
  'Promo yang sudah dipakai pesanan tidak bisa dihapus, nonaktifkan saja':
    'Promos used by orders cannot be deleted; deactivate them instead',
  'event_id tidak valid': 'Invalid event_id',
  'Status event tidak dikenal': 'Unknown event status',
  'Hanya event pending_review yang bisa disetujui': 'Only pending_review events can be approved',
  'Hanya event pending_review yang bisa ditolak': 'Only pending_review events can be rejected',
  'Event yang sudah punya pesanan tidak bisa dihapus, sembunyikan lewat published=false':
    'Events with orders cannot be deleted; hide them with published=false',
  'Kuota tidak bisa di bawah jumlah terjual dan ditahan':
    'Quota cannot be below the sold and held count',
  'Kategori yang sudah punya pesanan tidak bisa dihapus':
    'Categories with orders cannot be deleted',
  'Promotor tidak ditemukan': 'Promoter not found',
  'Pengguna tidak ditemukan': 'User not found',
  'Akun sendiri tidak bisa ditolak': 'You cannot reject your own account',
  'Tanggal from harus sebelum atau sama dengan to': 'The from date must be on or before to',
  'date_from tidak boleh setelah date_to': 'date_from must not be after date_to',
  'URL peta tidak valid': 'Invalid map URL',
  'URL peta harus http atau https': 'Map URL must use http or https',
  'URL poster harus http atau https': 'Poster URL must use http or https',
  'Terlalu banyak permintaan, coba lagi nanti': 'Too many requests, try again later',
  'Signature webhook salah': 'Invalid webhook signature',
  'Nominal webhook tidak sama dengan total pesanan': 'Webhook amount does not match order total',
};

const fragments: [string, string][] = [
  ['URL peta tidak valid', 'Invalid map URL'],
  ['URL peta harus http atau https', 'Map URL must use http or https'],
  ['date_from tidak boleh setelah date_to', 'date_from must not be after date_to'],
];

export function wantsEnglish(header: AcceptLanguage): boolean {
  const value = Array.isArray(header) ? header[0] : header;
  return value?.toLowerCase().startsWith('en') ?? false;
}

export function localizeMessage(message: string, header: AcceptLanguage): string {
  if (!wantsEnglish(header)) return message;
  const exact = en[message];
  if (exact) return exact;
  let out = message;
  if (out.startsWith('Input tidak valid: ')) {
    out = `Invalid input: ${out.slice('Input tidak valid: '.length)}`;
  }
  out = out.replace(
    /^Ukuran permintaan terlalu besar \(maks (.+)\)$/,
    'Request is too large (max $1)',
  );
  for (const [from, to] of fragments) out = out.replaceAll(from, to);
  return out;
}
