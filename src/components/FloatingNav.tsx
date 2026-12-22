import NavLinks from '@/components/NavLinks';
import Link from 'next/link';

// The floating glass nav used on the inner pages (projects, blog).
// `back` adds a link to the page this one was opened from.
export default function FloatingNav({ back }: { back?: string }) {
    return (
        <nav aria-label="Main" className="page-enter fixed top-6 left-4 md:left-1/2 md:-translate-x-1/2 z-50">
            <div
                className="flex items-center gap-5 md:gap-7 px-5 md:px-6 py-3 rounded-xl"
                style={{
                    background: 'var(--theme-nav-bg)',
                    backdropFilter: 'blur(32px) saturate(150%)',
                    WebkitBackdropFilter: 'blur(32px) saturate(150%)',
                    border: '1px solid var(--theme-nav-border)',
                    boxShadow: 'var(--theme-nav-shadow)',
                }}
            >
                {back && (
                    <Link
                        href={back}
                        className="group inline-flex items-center gap-2 border-r border-theme-divider pr-5 md:pr-7 text-sm text-theme-secondary hover:text-theme-primary transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-theme-primary"
                    >
                        <svg className="h-4 w-4 back-arrow" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 17L17 7M17 7H7M17 7v10" />
                        </svg>
                        back
                    </Link>
                )}
                <NavLinks />
            </div>
        </nav>
    );
}
