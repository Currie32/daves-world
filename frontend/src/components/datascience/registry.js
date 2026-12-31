import { lazy } from 'react';

// area -> demos. `python` demos start the Pyodide engine when opened.
export const AREAS = ['Statistics', 'Distributions', 'Machine learning'];

export const DEMOS = [
  { id: 'central-limit-theorem', area: 'Statistics', title: 'Central limit theorem', blurb: 'Averages of anything turn into a bell curve.', component: lazy(() => import('./demos/CLT')) },
  { id: 'regression', area: 'Statistics', title: 'Regression and correlation', blurb: 'Fit curves to dragged points; see overfitting.', component: lazy(() => import('./demos/Regression')) },
  { id: 'confidence-intervals', area: 'Statistics', title: 'Confidence intervals', blurb: 'What "95%" really means, over many samples.', component: lazy(() => import('./demos/ConfidenceIntervals')) },
  { id: 'distributions', area: 'Distributions', title: 'Distribution explorer', blurb: 'Normal, binomial, Poisson and more, with sliders.', component: lazy(() => import('./demos/Distributions')) },
  { id: 'bayes', area: 'Distributions', title: 'Bayesian updating', blurb: 'Flip a coin and watch belief sharpen.', component: lazy(() => import('./demos/Bayes')) },
  { id: 'kmeans', area: 'Machine learning', title: 'K-means clustering', blurb: 'Step through centres moving to fit the data.', component: lazy(() => import('./demos/KMeans')) },
  { id: 'decision-tree', area: 'Machine learning', title: 'Decision tree', blurb: 'Straight cuts that carve up the plane.', component: lazy(() => import('./demos/DecisionTree')) },
  { id: 'knn', area: 'Machine learning', title: 'k-nearest neighbours', blurb: 'Classify by a vote of the closest points.', component: lazy(() => import('./demos/KNN')) },
  { id: 'pca', area: 'Machine learning', title: 'Principal component analysis', blurb: 'Find the directions the data stretches.', component: lazy(() => import('./demos/PCA')) },
];
