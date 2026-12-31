exports.ago = (d) => `${Math.round((Date.now() - (+d || 0)) / 864e5)} days ago`;
exports.year = () => new Date().getFullYear();
