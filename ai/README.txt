Нейросеть «где потолок» для «Потолок на фото без точек» (iPhone 3.29, Android 3.50).
DeepLabV3 MobileNetV2, обучена на ADE20K (TensorFlow Models, Apache License 2.0):
https://storage.googleapis.com/download.tensorflow.org/models/deeplabv3_mnv2_ade20k_train_2018_12_03.tar.gz
Переведена в TF.js (tensorflowjs_converter, --quantize_float16; uint8 портит результат). Работает в телефоне, без интернета.
Набор ADE20K — для исследований: перед продажей приложения проверить условия.
