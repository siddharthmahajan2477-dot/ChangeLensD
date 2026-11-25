/* Line icons shared with the approved interface previews. */
const paths={lens:'<circle cx="9" cy="14" r="6"/><circle cx="15" cy="9" r="6"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',notes:'<path d="M5 3h14v12l-6 6H5zM13 21v-6h6"/>',report:'<path d="M4 20V5m0 15h16M9 16v-4m5 4V7m5 9v-6"/>',diagram:'<rect x="2" y="9" width="6" height="6" rx="1"/><rect x="16" y="3" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M8 12h4V6h4m-4 6v7h4"/>',workspace:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 4v16"/>',evidence:'<path d="m12 3 9 5-9 5-9-5zm-8 10 8 5 8-5m-16 4 8 5 8-5"/>',release:'<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 3h6v4H9zm-1 12 3 3 5-6"/>',work:'<path d="M3 7h7l2 2h9v11H3z"/>',intake:'<path d="m3 13 4-8h10l4 8v6H3zm0 0h5l2 3h4l2-3h5"/>',deployment:'<path d="m5 14 5-6 9-4-3 9-6 5-1-4zm1 3-3 4 5-2"/>',integrations:'<path d="m8 3 5 5m-1-7 5 5M5 7l7 7m-4-4-4 4 6 6 4-4m0-7 4-4"/>',coordination:'<path d="M3 20V5m0 15h18M8 16v-5m5 5V6m5 10V9"/>',privacy:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',crm:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m1-15a3 3 0 0 1 0 6m1 3q4 1 4 6"/>',menu:'<path d="M4 7h16M4 12h16M4 17h16"/>'};
export function diagramIcon(name) {
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('class','cld-icon');
  icon.setAttribute('aria-hidden','true');
  const markup=Object.hasOwn(paths,name)?paths[name]:paths.lens;
  const doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+markup+'</svg>','image/svg+xml');
  for(const child of doc.documentElement.children)icon.append(document.importNode(child,true));
  return icon;
}