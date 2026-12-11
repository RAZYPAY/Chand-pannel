export function Footer() {
  return (
    <footer className="border-t border-slate-800/80 bg-[#050714] mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} CHAND PANNEL. All rights reserved.</p>
          <p>Only authorized apps and verified APK packages are distributed.</p>
        </div>
      </div>
    </footer>
  );
}
