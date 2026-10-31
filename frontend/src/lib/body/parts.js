// Descriptions of each element of the circulation model, shown when the user
// clicks it in the diagram.

export const PARTS = {
  heart: { name: 'Heart', text: 'Two pumps side by side. The right ventricle sends oxygen-poor blood to the lungs; the left ventricle sends oxygen-rich blood to the body. In the 3D view the ventricles come from a statistical atlas of 630 healthy UK Biobank hearts imaged with MRI: of all the shapes in that atlas, the one shown is the most typical whose cavities hold this beat’s volumes, and it moves between its measured end-diastolic and end-systolic shapes so the left ventricle always holds the model’s current volume. The atria are not part of the model and stay static.' },
  arteries: { name: 'Systemic arteries', text: 'Every artery of the body, from the aorta to the arteries of the fingers. The model treats them as one elastic compartment, so they all share one pressure: the colour shows that pressure and they pulse with each beat.' },
  veins: { name: 'Systemic veins', text: 'Every vein returning blood to the heart. The model treats them as one large, compliant compartment holding most of the blood volume; the colour shows its pressure.' },
  pulmonary_arteries: { name: 'Pulmonary arteries', text: 'Carry oxygen-poor blood from the right ventricle into the lungs. One compartment in the model, inside the chest.' },
  pulmonary_veins: { name: 'Pulmonary veins', text: 'Return oxygen-rich blood from the lungs to the left heart. The model lumps them together with the left atrium.' },
  airways: { name: 'Airways', text: 'The bronchial tree, shown for orientation. Breathing is not part of the model yet.' },
  lv: { name: 'Left ventricle', text: 'Pumps oxygen-rich blood into the aorta. Modelled as a time-varying elastance: stiff when contracting, compliant when relaxing. It shares the septum with the right ventricle and both sit inside the pericardium.' },
  rv: { name: 'Right ventricle', text: 'Pumps oxygen-poor blood to the lungs. Same time-varying elastance model as the left ventricle, with a thinner, weaker wall.' },
  ao: { name: 'Aorta & arteries', text: 'Elastic arteries that store blood ejected in systole and release it during diastole. Their stiffness sets the gap between systolic and diastolic pressure.' },
  vc: { name: 'Vena cava & veins', text: 'Large, very compliant veins returning blood to the right heart. Most of the circulating volume sits in the veins.' },
  pa: { name: 'Pulmonary artery', text: 'Carries blood from the right ventricle into the lungs. Sits inside the chest, so chest pressure acts on it.' },
  pu: { name: 'Pulmonary veins & left atrium', text: 'Return oxygenated blood from the lungs to the left ventricle. The model lumps the left atrium in here; there is no active atrial contraction.' },
  sys: { name: 'Systemic resistance', text: 'The small arteries and arterioles of the body, where most of the pressure drop happens. Narrowing them (hypertension) raises arterial pressure.' },
  pul: { name: 'Pulmonary resistance', text: 'The small vessels of the lungs. Raising it (pulmonary hypertension) loads the right ventricle.' },
  mt: { name: 'Mitral valve', text: 'Lets blood from the lungs into the left ventricle. Opens when pressure pushes forward and closes when flow tries to reverse ("open on pressure, close on flow").' },
  av: { name: 'Aortic valve', text: 'Lets the left ventricle eject into the aorta. Narrowing it (aortic stenosis) forces the ventricle to generate more pressure.' },
  tc: { name: 'Tricuspid valve', text: 'Lets blood from the veins into the right ventricle.' },
  pv: { name: 'Pulmonary valve', text: 'Lets the right ventricle eject into the pulmonary artery.' },
};
