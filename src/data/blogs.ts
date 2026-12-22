export interface Blog {
    id: string;
    title: string;
    /** Where the post lives. Leave it out while it isn't published yet. */
    url?: string;
    date: string;
    claps?: number;
    tags: string[];
    /** Cover for the home page, from /public (images on other sites can't be used by the fold effect). */
    cover: string;
    /** Which part of the cover to keep when it is cropped: 0 = top, 1 = bottom. */
    coverFocus?: number;
}

export const blogs: Blog[] = [];

// Stand-ins that fill the home page until `blogs` has three posts. They never appear on the Blog page.
export const placeholderBlogs: Blog[] = [
    { id: 'placeholder-1', title: 'Your first blog title', date: 'Coming soon', tags: [], cover: '/images/booth/valley.webp', coverFocus: 0.55 },
    { id: 'placeholder-2', title: 'Your second blog title', date: 'Coming soon', tags: [], cover: '/images/background.jpg' },
    { id: 'placeholder-3', title: 'Your third blog title', date: 'Coming soon', tags: [], cover: '/images/booth/mountains.webp', coverFocus: 0.25 },
    { id: 'placeholder-4', title: 'Your fourth blog title', date: 'Coming soon', tags: [], cover: '/images/vagabond-mountains.jpg' },
    { id: 'placeholder-5', title: 'Your fifth blog title', date: 'Coming soon', tags: [], cover: '/images/background-ocean.webp', coverFocus: 0.2 },
];
