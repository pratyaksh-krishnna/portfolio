'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { FaGithub } from 'react-icons/fa';
import { FiArrowUpRight } from 'react-icons/fi';
import ConvexPhoto from './ConvexPhoto';
import { getSkillIcon } from './SkillBadges';

export interface Project {
    id: string;
    title: string;
    description: string;
    techStack: string[];
    status: 'Live' | 'In Progress' | 'Open Source';
    githubUrl?: string;
    liveUrl?: string;
    image?: string;
    /** Intrinsic size of `image`, so it can be served responsively without layout shift. */
    imageWidth?: number;
    imageHeight?: number;
    /** Set to the image's own flat edge colour to show all of it, extended to fill the frame, instead of cropping. */
    imageBackground?: string;
    /** Architecture diagram for the project's own page. The section stays hidden until this is set. */
    systemDesign?: { src: string; width: number; height: number };
    videoUrl?: string;
    postUrl?: string;
}

interface ProjectCardProps {
    project: Project;
    compact?: boolean;
}

const linkHover = 'hover:border-blue-500/50 hover:bg-blue-500/10 hover:text-blue-400';

const linkButton = 'inline-flex items-center gap-1.5 rounded-md border border-theme-badge-border bg-theme-badge-bg px-2 py-1 text-xs font-medium text-theme-badge-text transition-colors';

const monoFont = { fontFamily: "var(--font-geist-mono), 'Geist Mono', monospace" };

const VISIBLE_TAGS = 5;

export default function ProjectCard({ project, compact = false }: ProjectCardProps) {
    const cardLink = `/portfolio/projects/${project.id}?from=${compact ? 'projects' : 'home'}`;
    // Icon-only buttons where a text label would squeeze the title.
    const linkLabel = compact ? 'sr-only' : 'sr-only sm:not-sr-only';
    // The home page sizes match the rest of the wide home layout; the projects grid keeps the compact sizes.
    const titleSize = compact ? 'text-base' : 'text-base md:text-xl';
    const descriptionSize = compact ? 'text-sm leading-6' : 'text-sm leading-6 md:text-base md:leading-7';
    const tagSize = compact ? 'text-xs' : 'text-xs md:text-sm';

    const photoRef = useRef<HTMLDivElement>(null);
    const pointer = useRef({ x: 0, y: 0 });
    const [active, setActive] = useState(false);

    // Listens on the whole card because the title link's overlay sits above the photo.
    const handlePointerMove = (event: PointerEvent) => {
        const rect = photoRef.current?.getBoundingClientRect();
        if (!rect) return;
        const clamp = (value: number) => Math.max(-1, Math.min(1, value));
        pointer.current.x = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2);
        pointer.current.y = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2);
    };

    const visibleTags = project.techStack.slice(0, VISIBLE_TAGS);
    const hiddenTagCount = project.techStack.length - visibleTags.length;

    return (
        <div
            className="group relative flex h-full flex-col"
            onPointerEnter={(event) => setActive(event.pointerType !== 'touch')}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setActive(false)}
        >
            <div ref={photoRef} className="relative aspect-[16/10]">
                {project.image ? (
                    <ConvexPhoto
                        src={project.image}
                        alt={project.title}
                        width={project.imageWidth ?? 1200}
                        height={project.imageHeight ?? 750}
                        background={project.imageBackground}
                        sizes="(min-width: 1024px) 520px, (min-width: 768px) 45vw, 90vw"
                        active={active}
                        pointer={pointer}
                    />
                ) : (
                    <div className="flex h-full items-center justify-center rounded-lg bg-theme-card px-6 text-center text-lg tracking-tight text-theme-secondary" style={{ ...monoFont, fontWeight: 600 }}>
                        {project.title}
                    </div>
                )}

                {project.status === 'In Progress' && (
                    <span className="absolute top-2.5 right-2.5 text-xs px-2 py-1 bg-blue-500/90 text-white rounded font-medium">
                        {project.status}
                    </span>
                )}
            </div>

            <div className="mt-4 md:mt-5 flex flex-1 flex-col">
                <div className="mb-2 flex items-center justify-between gap-3">
                    {/* The ::after overlay stretches this link across the whole card. */}
                    <a
                        href={cardLink}
                        className={`block min-w-0 truncate ${titleSize} tracking-tight text-theme-primary group-hover:text-theme-icon-hover after:absolute after:inset-0 after:z-10 after:content-['']`}
                        style={{ ...monoFont, fontWeight: 600 }}
                    >
                        {project.title}
                    </a>
                    {(project.githubUrl || project.liveUrl) && (
                        <div className="relative z-20 flex shrink-0 items-center gap-2">
                            {project.githubUrl && (
                                <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" title="GitHub" className={`${linkButton} ${linkHover}`}>
                                    <FaGithub className="h-3.5 w-3.5" aria-hidden />
                                    <span className={linkLabel}>GitHub</span>
                                    <span className="sr-only"> repository for {project.title}</span>
                                </a>
                            )}
                            {project.liveUrl && (
                                <a href={project.liveUrl} target="_blank" rel="noopener noreferrer" title="Live site" className={`${linkButton} ${linkHover}`}>
                                    <FiArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                                    <span className={linkLabel}>Live</span>
                                    <span className="sr-only"> site for {project.title}</span>
                                </a>
                            )}
                        </div>
                    )}
                </div>
                {/* Clamped so every card's tech stack starts at the same height; the full text is on the detail page. */}
                <p className={`${descriptionSize} text-theme-muted mb-4 line-clamp-2`}>{project.description}</p>
                {project.techStack.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {visibleTags.map((tech) => {
                            const Icon = getSkillIcon(tech);
                            return (
                                <span key={tech} className={`${tagSize} inline-flex items-center gap-1.5 rounded-full border border-theme-divider bg-theme-badge-bg px-2.5 py-1 text-theme-badge-text`}>
                                    {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                                    {tech}
                                </span>
                            );
                        })}
                        {hiddenTagCount > 0 && (
                            <span className={`${tagSize} inline-flex items-center rounded-full border border-theme-divider bg-theme-badge-bg px-2.5 py-1 text-theme-badge-text`} title={project.techStack.slice(VISIBLE_TAGS).join(', ')}>
                                +{hiddenTagCount}
                            </span>
                        )}
                    </div>
                )}
                <span className={`${compact ? 'text-sm' : 'text-sm md:text-base'} mt-auto self-start pt-4 inline-flex items-center gap-1.5 text-theme-muted transition-colors group-hover:text-theme-primary`}>
                    View Project
                    <FiArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
                </span>
            </div>
        </div>
    );
}
